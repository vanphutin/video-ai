"""Google Drive router"""
import asyncio
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import re
import html

from fastapi import APIRouter, BackgroundTasks, Form
from fastapi.responses import JSONResponse, HTMLResponse

from config.settings import settings
from config.constants import TEMP_DIR, VIETNAMESE_SRT_SUFFIXES, MSG_INITIALIZING, MSG_CONNECTING_DRIVE, MSG_DOWNLOADING_VIDEO, MSG_DOWNLOADING_SRT, MSG_SCANNING_FOLDER
from core.exceptions import GoogleDriveException
from models.requests import DriveProcessRequest
from models.responses import ProcessResponse, DriveStatusResponse, DriveListResponse, ScanCourseResponse, ChapterInfo, LessonInfo
from repositories.job_repository import JobRepository
from services.drive_service import GoogleDriveManager, extract_file_id, download_public_drive_file
from services.pipeline import ProcessingPipeline
from utils.progress import ProgressManager, progress_manager
from utils.cache import TTSCache
from utils.logger import logger

router = APIRouter(prefix="/api/drive", tags=["drive"])

# Dependencies
tts_cache = TTSCache()
job_repository = JobRepository(TEMP_DIR)


@router.get("/status", response_model=DriveStatusResponse, name="Drive Status")
async def drive_status():
    """Check Google Drive connection status"""
    return DriveStatusResponse(
        has_credentials=GoogleDriveManager.has_credentials_file(),
        authenticated=GoogleDriveManager.is_authenticated()
    )


@router.get("/auth_url", name="Get Auth URL")
async def drive_auth_url():
    """Get Google OAuth authorization URL"""
    try:
        auth_url = GoogleDriveManager.get_auth_url(settings.DRIVE_AUTH_REDIRECT_URI)
        return JSONResponse(
            {"auth_url": auth_url},
            headers={"Cache-Control": "no-store, max-age=0"},
        )
    except FileNotFoundError as e:
        logger.error(f"Auth URL error: {e}")
        raise GoogleDriveException(str(e))
    except Exception as e:
        logger.error(f"Auth URL error: {e}", exc_info=True)
        raise GoogleDriveException(f"OAuth initialization error: {str(e)}")


def drive_callback_page(title: str, heading: str, message: str, color: str = "#22c55e") -> str:
    """Render a small self-contained OAuth callback page."""
    safe_title = html.escape(title)
    safe_heading = html.escape(heading)
    safe_message = html.escape(message)
    safe_color = html.escape(color)
    return f"""
    <html>
        <head>
            <title>{safe_title}</title>
            <style>
                body {{
                    font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
                    background: #090b10;
                    color: #f4f7fb;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    min-height: 100vh;
                    margin: 0;
                }}
                .card {{
                    width: min(480px, calc(100vw - 32px));
                    background: #151924;
                    border: 1px solid #2b3245;
                    padding: 32px;
                    border-radius: 14px;
                    box-shadow: 0 22px 70px rgba(0, 0, 0, 0.38);
                    text-align: center;
                }}
                h1 {{ color: {safe_color}; margin: 0 0 12px; font-size: 24px; }}
                p {{ color: #97a3b6; line-height: 1.6; margin: 0 0 24px; }}
                .btn {{
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    background: #6d6ff5;
                    color: white;
                    padding: 11px 18px;
                    border-radius: 9px;
                    text-decoration: none;
                    font-weight: 700;
                }}
            </style>
        </head>
        <body>
            <div class="card">
                <h1>{safe_heading}</h1>
                <p>{safe_message}</p>
                <a href="javascript:window.close()" class="btn">Close tab</a>
            </div>
        </body>
    </html>
    """


@router.get("/callback", response_class=HTMLResponse, name="OAuth Callback")
async def drive_callback(code: str | None = None, state: str = None, error: str | None = None):
    """Google OAuth callback handler"""
    if error:
        return drive_callback_page(
            "VidLearn AI - Google Drive Connection Failed",
            "Google Drive connection failed",
            f"Google returned an OAuth error: {error}. Close this tab and try connecting Google Drive again from the app.",
            "#ef4444",
        )

    if not code:
        return drive_callback_page(
            "VidLearn AI - Google Drive Connection Failed",
            "Missing authorization code",
            "Google did not return an authorization code. Close this tab and start the Google Drive connection again from the app.",
            "#ef4444",
        )

    try:
        GoogleDriveManager.save_token(settings.DRIVE_AUTH_REDIRECT_URI, code, state)
        logger.info("Google Drive authentication successful")
        return drive_callback_page(
            "VidLearn AI - Google Drive Connected",
            "Google Drive connected",
            "VidLearn AI is connected to your Google Drive account. Close this tab and return to the app.",
        )
        
        return """
        <html>
            <head>
                <title>VidLearn AI - Google Drive Connected</title>
                <style>
                    body {
                        font-family: 'Inter', sans-serif;
                        background: linear-gradient(135deg, #f0f4ff 0%, #faf5ff 100%);
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        height: 100vh;
                        margin: 0;
                    }
                    .card {
                        background: white;
                        padding: 3rem;
                        border-radius: 16px;
                        box-shadow: 0 10px 30px rgba(0,0,0,0.05);
                        text-align: center;
                        max-width: 450px;
                    }
                    h1 { color: #10b981; margin-bottom: 1rem; }
                    p { color: #64748b; line-height: 1.6; margin-bottom: 2rem; }
                    .btn {
                        background: #5d5fee;
                        color: white;
                        padding: 0.8rem 2rem;
                        border-radius: 8px;
                        text-decoration: none;
                        font-weight: 600;
                    }
                </style>
            </head>
            <body>
                <div class="card">
                    <h1>✓ Kết nối thành công!</h1>
                    <p>VidLearn AI đã kết nối thành công với tài khoản Google Drive của bạn. Bạn có thể đóng tab này và quay lại giao diện chính.</p>
                    <a href="javascript:window.close()" class="btn">Đóng cửa sổ</a>
                </div>
            </body>
        </html>
        """
    except Exception as e:
        logger.error(f"OAuth callback error: {e}", exc_info=True)
        error_text = str(e)
        if "invalid_grant" in error_text.lower() and GoogleDriveManager.is_authenticated():
            return drive_callback_page(
                "VidLearn AI - Google Drive Connected",
                "Google Drive already connected",
                "This authorization code was already used, but your Drive token is available. Close this tab and return to the app.",
            )

        if "invalid_grant" in error_text.lower():
            return drive_callback_page(
                "VidLearn AI - Google Drive Connection Failed",
                "Google Drive sign-in expired",
                "Google rejected this authorization code because it expired or was already used. Close this tab, return to VidLearn AI, and click Connect Google Drive again.",
                "#ef4444",
            )

        if "pkce verifier" in error_text.lower() or "oauth session expired" in error_text.lower():
            return drive_callback_page(
                "VidLearn AI - Google Drive Connection Failed",
                "Google Drive sign-in session expired",
                "The login session expired before Google returned the authorization code. Close this tab, return to VidLearn AI, and click Connect Google Drive again.",
                "#ef4444",
            )

        return drive_callback_page(
            "VidLearn AI - Google Drive Connection Failed",
            "Google Drive connection failed",
            f"{error_text}. Close this tab and try connecting Google Drive again from the app.",
            "#ef4444",
        )
        return f"""
        <html>
            <head><title>Error Connecting</title></head>
            <body style="font-family: sans-serif; text-align: center; padding: 3rem;">
                <h1 style="color:red">Lỗi kết nối: {str(e)}</h1>
                <p>Vui lòng đóng tab này và thử lại.</p>
            </body>
        </html>
        """


@router.post("/logout", name="Logout")
async def drive_logout():
    """Logout from Google Drive"""
    GoogleDriveManager.logout()
    logger.info("User logged out from Google Drive")
    return {"status": "success"}


def parse_srt_duration_millis(srt_text: str) -> int | None:
    """Return the latest subtitle end timestamp in milliseconds."""
    matches = re.findall(
        r'(\d{1,2}):(\d{2}):(\d{2})[,\.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,\.](\d{1,3})',
        srt_text,
    )
    if not matches:
        return None

    max_duration = 0
    for match in matches:
        h, m, s, ms = match[4:8]
        ms_padded = str(ms).ljust(3, "0")[:3]
        end_ms = ((int(h) * 3600 + int(m) * 60 + int(s)) * 1000) + int(ms_padded)
        max_duration = max(max_duration, end_ms)

    return max_duration or None


def decode_srt_bytes(content: bytes) -> str:
    """Decode SRT bytes from common encodings used by downloaded subtitles."""
    for encoding in ("utf-8-sig", "utf-8", "utf-16", "cp1258", "latin-1"):
        try:
            return content.decode(encoding)
        except UnicodeDecodeError:
            continue
    return content.decode("utf-8", errors="ignore")


def get_srt_duration_millis(creds, file_id: str) -> int | None:
    """Extract duration from SRT file via Google Drive"""
    from google.auth.transport.requests import AuthorizedSession
    try:
        authed_session = AuthorizedSession(creds)
        url = f"https://www.googleapis.com/drive/v3/files/{file_id}?alt=media"
        response = authed_session.get(url, timeout=10)
        
        if response.status_code == 200:
            return parse_srt_duration_millis(decode_srt_bytes(response.content))
    except Exception as e:
        logger.error(f"Failed to get SRT duration for {file_id}: {e}")
    return None


def find_matching_srt(video_name: str, srts: list) -> dict:
    """Find matching SRT file for video by name similarity"""
    video_base = Path(video_name).stem.lower()
    best_match = None
    best_score = 0
    
    for srt in srts:
        srt_name = srt.get('name', '')
        srt_base = Path(srt_name).stem.lower()
        
        score = 0
        if srt_base == video_base:
            score = 100
        elif srt_base.startswith(video_base):
            score = 80 - (len(srt_base) - len(video_base))
        elif video_base.startswith(srt_base):
            score = 60 - (len(video_base) - len(srt_base))
        elif srt_base in video_base or video_base in srt_base:
            score = 40
        
        if score > 0:
            if any(suffix in srt_name.lower() for suffix in VIETNAMESE_SRT_SUFFIXES) or srt_base.lower() in ('vi', 'vn'):
                score += 50
            if score > best_score:
                best_score = score
                best_match = srt
    
    return best_match


@router.get("/list", response_model=DriveListResponse, name="List Drive Files")
async def drive_list(folder_id: str = "root"):
    """List files from Google Drive folder"""
    try:
        logger.debug(f"Listing files from folder {folder_id}")
        files = GoogleDriveManager.list_files(folder_id)
        
        # Separate videos and SRTs
        videos = []
        srts = []
        
        for f in files:
            mime = f.get('mimeType', '')
            is_shortcut = mime == 'application/vnd.google-apps.shortcut'
            target_mime = f.get('shortcutDetails', {}).get('targetMimeType') if is_shortcut else mime
            
            if target_mime and target_mime.startswith('video/'):
                videos.append(f)
            elif f.get('name', '').endswith('.srt') or target_mime == 'application/x-subrip':
                srts.append(f)
        
        # Skip resolving missing duration metadata via SRT parsing to prevent timeouts and latency
        pass
        
        return DriveListResponse(files=files)
    
    except PermissionError as e:
        logger.error(f"Drive list permission error: {e}")
        raise GoogleDriveException(str(e))
    except Exception as e:
        logger.error(f"Drive list error: {e}", exc_info=True)
        raise GoogleDriveException(str(e))


def resolve_folder_files(folder_id: str) -> tuple:
    """Extract first video and SRT from a Google Drive folder"""
    files = GoogleDriveManager.list_files(folder_id)
    videos = []
    srts = []
    
    for f in files:
        mime = f.get("mimeType", "")
        name = f.get("name", "")
        name_lower = name.lower()
        
        if mime.startswith("video/") or name_lower.endswith((".mp4", ".mkv", ".mov", ".avi")):
            videos.append(f)
        elif name_lower.endswith(".srt") or mime == "application/x-subrip":
            srts.append(f)

    video = videos[0] if videos else None
    if video:
        matched_srt = find_matching_srt(video.get("name", ""), srts)
    else:
        matched_srt = next(
            (srt for srt in srts if any(suffix in srt.get("name", "").lower() for suffix in VIETNAMESE_SRT_SUFFIXES)),
            srts[0] if srts else None,
        )
    
    return (
        _resolve_id(video) if video else None,
        _resolve_id(matched_srt) if matched_srt else None,
        video.get("name") if video else None,
        matched_srt.get("name") if matched_srt else None,
    )


VIDEO_EXTENSIONS = {".mp4", ".mkv", ".mov", ".avi"}


def _is_video_file(file: dict) -> bool:
    """Check if a Drive file entry is a video."""
    mime = file.get("mimeType", "")
    name = file.get("name", "").lower()
    is_shortcut = mime == "application/vnd.google-apps.shortcut"
    target_mime = file.get("shortcutDetails", {}).get("targetMimeType", mime) if is_shortcut else mime
    return (target_mime.startswith("video/") or
            any(name.endswith(ext) for ext in VIDEO_EXTENSIONS))


def _is_srt_file(file: dict) -> bool:
    """Check if a Drive file entry is an SRT subtitle."""
    mime = file.get("mimeType", "")
    name = file.get("name", "").lower()
    is_shortcut = mime == "application/vnd.google-apps.shortcut"
    target_mime = file.get("shortcutDetails", {}).get("targetMimeType", mime) if is_shortcut else mime
    return name.endswith(".srt") or target_mime == "application/x-subrip"


def _resolve_id(file: dict) -> str:
    """Return the real file ID (resolving shortcuts)."""
    if file.get("mimeType") == "application/vnd.google-apps.shortcut":
        return file.get("shortcutDetails", {}).get("targetId", file["id"])
    return file["id"]


def _extract_duration_ms(file: dict) -> int | None:
    """Extract duration in milliseconds from videoMediaMetadata if available."""
    meta = file.get("videoMediaMetadata") or {}
    raw = meta.get("durationMillis")
    if raw:
        try:
            return int(raw)
        except (ValueError, TypeError):
            pass
    return None


def scan_single_chapter(chapter_folder: dict) -> ChapterInfo | None:
    """
    Scan one chapter folder, pair videos with SRTs, return ChapterInfo.
    Returns None if the folder has no video files (will be filtered out by caller).
    """
    chapter_id = _resolve_id(chapter_folder)
    chapter_name = chapter_folder.get("name", "")

    try:
        files = GoogleDriveManager.list_files(chapter_id)
    except Exception as e:
        logger.warning(f"[scan_single_chapter] Failed to list files in '{chapter_name}' ({chapter_id}): {e}")
        return None

    videos = [f for f in files if _is_video_file(f)]
    srts = [f for f in files if _is_srt_file(f)]

    if not videos:
        logger.warning(f"[scan_single_chapter] No videos in chapter '{chapter_name}' — skipping")
        return None

    lessons: list[LessonInfo] = []
    creds = None  # lazily fetched if needed for SRT duration

    for video in videos:
        video_id = _resolve_id(video)
        video_name = video.get("name", "")
        matched_srt = find_matching_srt(video_name, srts)

        duration_ms = _extract_duration_ms(video)
        if duration_ms is None:
            try:
                duration_ms = _extract_duration_ms(GoogleDriveManager.get_file_metadata(video_id))
            except Exception as e:
                logger.debug(f"[scan_single_chapter] Video metadata duration lookup failed for '{video_name}': {e}")
        if duration_ms is None and matched_srt:
            try:
                if creds is None:
                    creds = GoogleDriveManager.get_credentials()
                if creds:
                    duration_ms = get_srt_duration_millis(creds, _resolve_id(matched_srt))
            except Exception as e:
                logger.debug(f"[scan_single_chapter] SRT duration fallback failed for '{video_name}': {e}")

        lessons.append(LessonInfo(
            video_id=video_id,
            video_name=video_name,
            srt_id=_resolve_id(matched_srt) if matched_srt else None,
            srt_name=matched_srt.get("name") if matched_srt else None,
            duration_ms=duration_ms,
        ))

    return ChapterInfo(
        chapter_id=chapter_id,
        chapter_name=chapter_name,
        lesson_count=len(lessons),
        lessons=lessons,
        lessons_loaded=True,
    )


def chapter_shell(chapter_folder: dict) -> ChapterInfo:
    """Return chapter metadata without scanning videos inside it."""
    return ChapterInfo(
        chapter_id=_resolve_id(chapter_folder),
        chapter_name=chapter_folder.get("name", ""),
        lesson_count=0,
        lessons=[],
        lessons_loaded=False,
    )


@router.get("/scan-course", response_model=ScanCourseResponse, name="Scan Course Structure")
async def scan_course(
    folder_id: str,
    offset: int = 0,
    limit: int = 1,
    include_lessons: bool = True,
):
    """
    Return paginated chapter structure for a parent Google Drive folder.
    Each chapter = one subfolder; each lesson = one video (+ optional SRT).
    """
    # Clamp limit to prevent abuse
    limit = max(1, min(limit, 10))
    offset = max(0, offset)

    if not GoogleDriveManager.is_authenticated():
        from fastapi import HTTPException
        raise HTTPException(status_code=403, detail="User is not authenticated with Google Drive")

    try:
        # Step 1: List direct children of the parent folder (single API call)
        all_children = await asyncio.to_thread(GoogleDriveManager.list_files, folder_id)
    except PermissionError as e:
        from fastapi import HTTPException
        raise HTTPException(status_code=403, detail=str(e))
    except Exception as e:
        from fastapi import HTTPException
        logger.error(f"[scan_course] Failed to list folder {folder_id}: {e}", exc_info=True)
        raise HTTPException(status_code=404, detail=f"Folder not found or access denied: {str(e)}")

    # Step 2: Keep only subfolders (chapters)
    all_chapter_folders = [
        f for f in all_children
        if f.get("mimeType") == "application/vnd.google-apps.folder"
    ]
    total_chapters = len(all_chapter_folders)

    # Step 3: Slice — only scan the requested page
    page_folders = all_chapter_folders[offset: offset + limit]

    if include_lessons:
        # Step 4: Concurrent scan of each chapter in the slice
        chapter_results = await asyncio.gather(*[
            asyncio.to_thread(scan_single_chapter, folder)
            for folder in page_folders
        ])
        chapters = [c for c in chapter_results if c is not None]
    else:
        chapters = [chapter_shell(folder) for folder in page_folders]

    actual_count = len(page_folders)
    next_offset = offset + actual_count
    has_more = next_offset < total_chapters

    logger.info(
        f"[scan_course] folder={folder_id} offset={offset} limit={limit} "
        f"total={total_chapters} returned={len(chapters)} has_more={has_more}"
    )

    return ScanCourseResponse(
        chapters=chapters,
        total_chapters=total_chapters,
        has_more=has_more,
        next_offset=next_offset,
    )


@router.get("/chapter-lessons", response_model=ChapterInfo, name="Scan Chapter Lessons")
async def scan_chapter_lessons(
    chapter_id: str,
    chapter_name: str = "",
):
    """Scan one chapter folder and return its lessons."""
    if not GoogleDriveManager.is_authenticated():
        from fastapi import HTTPException
        raise HTTPException(status_code=403, detail="User is not authenticated with Google Drive")

    chapter = await asyncio.to_thread(
        scan_single_chapter,
        {
            "id": chapter_id,
            "name": chapter_name,
            "mimeType": "application/vnd.google-apps.folder",
        },
    )
    if chapter is None:
        return ChapterInfo(
            chapter_id=chapter_id,
            chapter_name=chapter_name,
            lesson_count=0,
            lessons=[],
            lessons_loaded=True,
        )
    return chapter


async def process_drive_job(
    job_id: str,
    video_id_or_url: str,
    srt_id_or_url: str,
    source_type: str,
    pm: ProgressManager,
    audio_only: bool = False,
    tts_engine: str = "edge",
    tts_voice: str = None,
    bg_volume: float = 0.0
):
    """Background task to process files from Google Drive"""
    try:
        job_dir = TEMP_DIR / job_id
        job_dir.mkdir(exist_ok=True)
        
        await pm.update(job_id, 2, MSG_CONNECTING_DRIVE)
        
        video_id = extract_file_id(video_id_or_url) if video_id_or_url else None
        srt_id = extract_file_id(srt_id_or_url)
        
        if not srt_id:
            raise ValueError("Invalid Google Drive SRT file ID or URL")
        
        # Check if srt_id or video_id is a folder
        is_folder = False
        target_folder_id = None
        
        try:
            srt_meta = GoogleDriveManager.get_file_metadata(srt_id)
            if srt_meta.get("mimeType") == "application/vnd.google-apps.folder":
                is_folder = True
                target_folder_id = srt_id
        except Exception:
            pass
        
        if not is_folder and video_id:
            try:
                video_meta = GoogleDriveManager.get_file_metadata(video_id)
                if video_meta.get("mimeType") == "application/vnd.google-apps.folder":
                    is_folder = True
                    target_folder_id = video_id
            except Exception:
                pass
        
        video_filename = "video.mp4" if not audio_only else None
        srt_filename = "subtitle.srt"
        
        if is_folder:
            await pm.update(job_id, 3, MSG_SCANNING_FOLDER)
            f_video_id, f_srt_id, f_video_name, f_srt_name = resolve_folder_files(target_folder_id)
            if not f_srt_id:
                raise ValueError("No SRT file found in the folder")
            srt_id = f_srt_id
            srt_filename = f_srt_name
            if not audio_only:
                if not f_video_id:
                    raise ValueError("No video file found in the folder")
                video_id = f_video_id
                video_filename = f_video_name
        else:
            if not audio_only and not video_id:
                raise ValueError("Invalid Google Drive video file ID or URL")
            
            if source_type == "explorer":
                if not audio_only and video_id:
                    try:
                        video_meta = GoogleDriveManager.get_file_metadata(video_id)
                        video_filename = video_meta.get("name", "video.mp4")
                    except Exception:
                        pass
                try:
                    srt_meta = GoogleDriveManager.get_file_metadata(srt_id)
                    srt_filename = srt_meta.get("name", "subtitle.srt")
                except Exception:
                    pass
        
        video_path = job_dir / video_filename if video_filename else None
        srt_path = job_dir / srt_filename
        
        # Download files
        if not audio_only and video_id and video_path:
            await pm.update(job_id, 5, MSG_DOWNLOADING_VIDEO)
            if source_type == "link":
                await download_public_drive_file(video_id, str(video_path))
            else:
                await asyncio.to_thread(GoogleDriveManager.download_file_by_id, video_id, str(video_path))
        
        await pm.update(job_id, 8, MSG_DOWNLOADING_SRT)
        if source_type == "link":
            await download_public_drive_file(srt_id, str(srt_path))
        else:
            await asyncio.to_thread(GoogleDriveManager.download_file_by_id, srt_id, str(srt_path))
        
        # Calculate srt_hash
        import hashlib
        with open(srt_path, "rb") as f:
            srt_content = f.read()
        srt_hash = hashlib.md5(srt_content).hexdigest()

        # Save metadata
        from models.domain import JobMetadata
        metadata = JobMetadata(
            job_id=job_id,
            video_path=str(video_path) if video_path else None,
            srt_path=str(srt_path),
            video_filename=video_filename,
            srt_filename=srt_filename,
            audio_only=audio_only,
            mode="drive",
            tts_engine=tts_engine,
            tts_voice=tts_voice,
            srt_hash=srt_hash,
            bg_volume=bg_volume
        )
        job_repository.save_metadata(job_id, metadata)
        
        # Continue with standard processing
        await ProcessingPipeline.process(
            job_id=job_id,
            video_path=str(video_path) if video_path else None,
            srt_path=str(srt_path),
            progress_manager=pm,
            tts_cache=tts_cache,
            audio_only=audio_only,
            tts_engine=tts_engine,
            tts_voice=tts_voice,
            bg_volume=bg_volume
        )
    
    except asyncio.CancelledError:
        logger.info(f"Drive job {job_id} cancelled by user")
        await pm.update(job_id, 0, "Tiến trình đã bị hủy bởi người dùng", status="cancelled")
        raise
    except Exception as e:
        logger.error(f"Drive job error for {job_id}: {e}", exc_info=True)
        await pm.update(job_id, 0, f"Google Drive error: {str(e)}", status="error")
    finally:
        pm.unregister_task(job_id)
 
 
@router.post("/process", response_model=ProcessResponse, name="Process Drive Files")
async def process_drive_files(
    req: DriveProcessRequest
):
    """Process video and SRT files from Google Drive"""
    try:
        import uuid
        import json
        from models.domain import JobMetadata
        from repositories.job_repository import JobRepository
        from config.constants import TEMP_DIR
        
        job_id = str(uuid.uuid4())
        job_repository = JobRepository(TEMP_DIR)
        
        logger.info(f"Queueing Google Drive job: {job_id}")
        
        metadata = JobMetadata(
            job_id=job_id,
            video_path=None,
            srt_path="",
            video_filename="video.mp4" if not req.audio_only else None,
            srt_filename="subtitle.srt",
            audio_only=req.audio_only,
            mode="drive",
            tts_engine=req.tts_engine,
            tts_voice=req.tts_voice,
            srt_hash="",
            bg_volume=req.bg_volume or 0.0
        )
        
        request_params = json.dumps({
            "video_id_or_url": req.video_id_or_url,
            "srt_id_or_url": req.srt_id_or_url,
            "source_type": req.source_type.value,
            "custom_preserved_terms": req.custom_preserved_terms
        })
        
        # Save metadata with pending status
        job_repository.save_metadata(job_id, metadata, status="pending", request_params=request_params)
        # Set initial status to pending
        await progress_manager.update(job_id, 0, "Đang chờ trong hàng đợi...", status="pending")
        
        return ProcessResponse(job_id=job_id, status="pending")
    except Exception as e:
        logger.error(f"Drive process error: {e}", exc_info=True)
        raise GoogleDriveException(str(e))
