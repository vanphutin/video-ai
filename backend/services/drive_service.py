import os
import re
import io
import json
import time
import httpx
from typing import Dict, List, Any
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import Flow
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseDownload

SCOPES = ['https://www.googleapis.com/auth/drive.readonly']

# Always resolve paths relative to this file (backend/services/drive_service.py)
_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CREDENTIALS_FILE = os.path.join(_BACKEND_DIR, 'credentials.json')
TOKEN_FILE = os.path.join(_BACKEND_DIR, 'token.json')
DATA_DIR = os.path.join(_BACKEND_DIR, 'data')
OAUTH_STATE_FILE = os.path.join(DATA_DIR, 'drive_oauth_state.json')
OAUTH_STATE_TTL_SECONDS = 600

def extract_file_id(url_or_id: str) -> str:
    if not url_or_id:
        return ""
    # If it is a clean ID (usually 25-45 characters, no slashes/dots)
    if "/" not in url_or_id and "." not in url_or_id and len(url_or_id) > 15:
        return url_or_id
    
    # Matches: /file/d/{id}/ or /d/{id}/ or /folders/{id} or ?id={id}
    patterns = [
        r'/file/d/([a-zA-Z0-9_-]+)',
        r'/d/([a-zA-Z0-9_-]+)',
        r'/folders/([a-zA-Z0-9_-]+)',
        r'[?&]id=([a-zA-Z0-9_-]+)'
    ]
    for pattern in patterns:
        match = re.search(pattern, url_or_id)
        if match:
            return match.group(1)
    return url_or_id


async def download_public_drive_file(file_id: str, destination: str):
    """Downloads a public Google Drive file by ID, handling large file virus warnings.
    Uses streaming to avoid buffering entire file in RAM."""
    URL = "https://docs.google.com/uc?export=download"
    async with httpx.AsyncClient(follow_redirects=True, timeout=600.0) as client:
        # First request — check if we need to confirm virus scan
        response = await client.get(URL, params={"id": file_id})
        
        download_url = None
        download_params = None
        
        # Check if we got a Google Drive virus scan warning page with a form
        form_match = re.search(r'<form id="download-form".*?</form>', response.text, re.DOTALL)
        if form_match:
            form_html = form_match.group(0)
            action_match = re.search(r'action="([^"]+)"', form_html)
            download_url = action_match.group(1) if action_match else "https://drive.usercontent.google.com/download"
            
            # Resolve relative action URL if needed
            if download_url.startswith("/"):
                download_url = "https://drive.google.com" + download_url
                
            inputs = re.findall(r'<input\s+[^>]*>', form_html)
            download_params = {}
            for inp in inputs:
                name_match = re.search(r'name="([^"]+)"', inp)
                value_match = re.search(r'value="([^"]*)"', inp)
                if name_match:
                    name = name_match.group(1)
                    value = value_match.group(1) if value_match else ""
                    download_params[name] = value
        else:
            # Fallback to the old cookie/confirm token method
            confirm_token = None
            for cookie_name, cookie_value in response.cookies.items():
                if cookie_name.startswith("download_warning"):
                    confirm_token = cookie_value
                    break
                    
            if not confirm_token:
                match = re.search(r'confirm=([0-9A-Za-z_]+)', response.text)
                if match:
                    confirm_token = match.group(1)
                    
            if confirm_token:
                download_url = URL
                download_params = {"id": file_id, "confirm": confirm_token}
        
        # Streaming download — write directly to file
        if download_url and download_params:
            async with client.stream("GET", download_url, params=download_params) as stream:
                stream.raise_for_status()
                downloaded = 0
                with open(destination, 'wb') as f:
                    async for chunk in stream.aiter_bytes(chunk_size=65536):
                        f.write(chunk)
                        downloaded += len(chunk)
                        if downloaded % (10 * 1024 * 1024) == 0:  # Log every 10MB
                            print(f"[DRIVE DOWNLOAD] {downloaded // (1024*1024)}MB downloaded...")
                print(f"[DRIVE DOWNLOAD] ✅ Complete: {downloaded // (1024*1024)}MB → {destination}")
        else:
            # Small file — no confirmation needed, direct write
            with open(destination, 'wb') as f:
                f.write(response.content)
            print(f"[DRIVE DOWNLOAD] ✅ Direct download: {len(response.content)} bytes → {destination}")


class GoogleDriveManager:
    @staticmethod
    def _load_oauth_states() -> Dict[str, Dict[str, Any]]:
        os.makedirs(DATA_DIR, exist_ok=True)
        if not os.path.exists(OAUTH_STATE_FILE):
            return {}
        try:
            with open(OAUTH_STATE_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            return data if isinstance(data, dict) else {}
        except Exception as e:
            print(f"[DRIVE SERVICE] Failed to load OAuth state store: {e}")
            return {}

    @staticmethod
    def _save_oauth_states(states: Dict[str, Dict[str, Any]]):
        os.makedirs(DATA_DIR, exist_ok=True)
        try:
            with open(OAUTH_STATE_FILE, "w", encoding="utf-8") as f:
                json.dump(states, f, indent=2)
        except Exception as e:
            print(f"[DRIVE SERVICE] Failed to save OAuth state store: {e}")

    @classmethod
    def _remember_oauth_state(cls, state: str, code_verifier: str):
        now = time.time()
        states = {
            key: value
            for key, value in cls._load_oauth_states().items()
            if now - float(value.get("created_at", 0)) < OAUTH_STATE_TTL_SECONDS
        }
        states[state] = {
            "code_verifier": code_verifier,
            "created_at": now,
        }
        cls._save_oauth_states(states)

    @classmethod
    def _consume_oauth_state(cls, state: str | None) -> str | None:
        if not state:
            return None
        states = cls._load_oauth_states()
        entry = states.pop(state, None)
        cls._save_oauth_states(states)
        if not entry:
            return None
        if time.time() - float(entry.get("created_at", 0)) > OAUTH_STATE_TTL_SECONDS:
            return None
        verifier = entry.get("code_verifier")
        return verifier if isinstance(verifier, str) else None

    @staticmethod
    def get_credentials():
        creds = None
        if os.path.exists(TOKEN_FILE):
            try:
                creds = Credentials.from_authorized_user_file(TOKEN_FILE, SCOPES)
            except Exception as e:
                print(f"[DRIVE SERVICE] Failed to load token.json: {e}")
                
        # If there are no (valid) credentials available, let the user log in.
        if creds and creds.expired and creds.refresh_token:
            try:
                creds.refresh(Request())
                with open(TOKEN_FILE, 'w') as token:
                    token.write(creds.to_json())
            except Exception as e:
                print(f"[DRIVE SERVICE] Failed to refresh token: {e}")
                creds = None
        return creds

    @classmethod
    def is_authenticated(cls) -> bool:
        try:
            creds = cls.get_credentials()
            return creds is not None and creds.valid
        except Exception as e:
            print(f"[DRIVE SERVICE] Authentication check error: {e}")
            return False

    @classmethod
    def has_credentials_file(cls) -> bool:
        return os.path.exists(CREDENTIALS_FILE)

    @classmethod
    def get_auth_url(cls, redirect_uri: str) -> str:
        if not os.path.exists(CREDENTIALS_FILE):
            raise FileNotFoundError(f"Missing {CREDENTIALS_FILE} in backend folder.")
        
        flow = Flow.from_client_secrets_file(
            CREDENTIALS_FILE,
            scopes=SCOPES,
            redirect_uri=redirect_uri
        )
        flow.autogenerate_code_verifier = True
        auth_url, state = flow.authorization_url(
            access_type='offline',
            include_granted_scopes='true',
            prompt='consent'
        )
        if flow.code_verifier:
            cls._remember_oauth_state(state, flow.code_verifier)
        return auth_url

    @classmethod
    def save_token(cls, redirect_uri: str, code: str, state: str | None = None):
        if not os.path.exists(CREDENTIALS_FILE):
            raise FileNotFoundError(f"Missing {CREDENTIALS_FILE} in backend folder.")

        code_verifier = cls._consume_oauth_state(state)
        if not code_verifier:
            raise ValueError("OAuth session expired or missing PKCE verifier. Please start Google Drive connection again.")
        
        flow = Flow.from_client_secrets_file(
            CREDENTIALS_FILE,
            scopes=SCOPES,
            redirect_uri=redirect_uri,
            state=state,
            code_verifier=code_verifier,
        )
        flow.fetch_token(code=code)
        creds = flow.credentials
        with open(TOKEN_FILE, 'w') as token:
            token.write(creds.to_json())
        return creds

    @classmethod
    def logout(cls):
        if os.path.exists(TOKEN_FILE):
            os.remove(TOKEN_FILE)

    @classmethod
    def list_files(cls, folder_id: str = "root") -> List[Dict[str, Any]]:
        creds = cls.get_credentials()
        if not creds or not creds.valid:
            raise PermissionError("User is not authenticated with Google Drive")
            
        service = build('drive', 'v3', credentials=creds)
        
        # Build query to list folders, videos, and SRT files inside folder_id
        query = f"'{folder_id}' in parents and trashed = false"
        
        results = service.files().list(
            q=query,
            pageSize=150,
            fields="files(id, name, mimeType, size, shortcutDetails, videoMediaMetadata)",
            orderBy="folder,name"
        ).execute()
        
        return results.get('files', [])

    @classmethod
    def get_file_metadata(cls, file_id: str) -> Dict[str, Any]:
        creds = cls.get_credentials()
        if not creds or not creds.valid:
            raise PermissionError("User is not authenticated with Google Drive")
            
        service = build('drive', 'v3', credentials=creds)
        return service.files().get(fileId=file_id, fields="id, name, mimeType, size, videoMediaMetadata").execute()

    @classmethod
    def download_file_by_id(cls, file_id: str, destination: str):
        creds = cls.get_credentials()
        if not creds or not creds.valid:
            raise PermissionError("User is not authenticated with Google Drive")

        # Network reads from Drive can time out on large videos. Download to a
        # temporary sibling file and retry the complete transfer so callers
        # never see a truncated destination as a successful download.
        partial_destination = f"{destination}.part"
        max_attempts = 3

        for attempt in range(1, max_attempts + 1):
            try:
                if os.path.exists(partial_destination):
                    os.remove(partial_destination)

                service = build('drive', 'v3', credentials=creds)
                request = service.files().get_media(fileId=file_id)
                with open(partial_destination, 'wb') as f:
                    downloader = MediaIoBaseDownload(
                        f,
                        request,
                        chunksize=8 * 1024 * 1024,
                    )
                    done = False
                    while not done:
                        _, done = downloader.next_chunk(num_retries=3)

                os.replace(partial_destination, destination)
                return
            except (TimeoutError, OSError) as exc:
                if os.path.exists(partial_destination):
                    os.remove(partial_destination)
                if attempt >= max_attempts:
                    raise

                delay = 2 ** (attempt - 1)
                print(
                    f"[DRIVE] Download timed out for file {file_id}; "
                    f"retrying in {delay}s ({attempt}/{max_attempts - 1}): {exc}"
                )
                time.sleep(delay)
