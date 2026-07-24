"""Safe YouTube video and subtitle acquisition for the dubbing pipeline."""

import asyncio
import logging
import os
import threading
import time
from pathlib import Path
from urllib.parse import urlparse


ALLOWED_YOUTUBE_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
}

_rate_limit_lock = threading.Lock()
_rate_limited_until = 0.0
logger = logging.getLogger("video-sub-ai")


def _is_locked_browser_cookie_error(exc: Exception) -> bool:
    """Return whether yt-dlp failed because Chromium has locked its cookie DB."""
    message = str(exc).lower()
    return "could not copy" in message and "cookie database" in message


def _without_browser_cookies(options: dict) -> dict:
    fallback = dict(options)
    fallback.pop("cookiesfrombrowser", None)
    return fallback


def validate_youtube_url(url: str) -> str:
    value = (url or "").strip()
    parsed = urlparse(value)
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in {"http", "https"} or host not in ALLOWED_YOUTUBE_HOSTS:
        raise ValueError("URL must point to youtube.com or youtu.be")
    return value


def _preferred_language(tracks: dict) -> str | None:
    """Choose one language only, preferring exact and regional English over Vietnamese."""
    keys = [str(key) for key in tracks]
    for prefix in ("en", "vi"):
        if prefix in tracks:
            return prefix
        regional = sorted(key for key in keys if key.lower().startswith(prefix + "-"))
        if regional:
            return regional[0]
    return None


def _cookie_options() -> dict:
    cookie_file = os.getenv("YOUTUBE_COOKIES_FILE", "").strip()
    if cookie_file:
        path = Path(cookie_file).expanduser().resolve()
        if not path.is_file():
            raise RuntimeError(f"YOUTUBE_COOKIES_FILE does not exist: {path}")
        return {"cookiefile": str(path)}

    browser = os.getenv("YOUTUBE_COOKIES_FROM_BROWSER", "").strip().lower()
    if browser:
        allowed = {"brave", "chrome", "chromium", "edge", "firefox", "opera", "safari", "vivaldi", "whale"}
        if browser not in allowed:
            raise RuntimeError(f"Unsupported YOUTUBE_COOKIES_FROM_BROWSER value: {browser}")
        profile = os.getenv("YOUTUBE_BROWSER_PROFILE", "").strip() or None
        return {"cookiesfrombrowser": (browser, profile)}
    return {}


def _mark_rate_limited() -> None:
    global _rate_limited_until
    cooldown = max(60, int(os.getenv("YOUTUBE_429_COOLDOWN_SECONDS", "900")))
    with _rate_limit_lock:
        _rate_limited_until = max(_rate_limited_until, time.time() + cooldown)


def _check_rate_limit_cooldown() -> None:
    with _rate_limit_lock:
        remaining = int(_rate_limited_until - time.time())
    if remaining > 0:
        raise RuntimeError(
            f"YouTube subtitle requests are cooling down after HTTP 429. Retry in about {remaining // 60 + 1} minutes, "
            "or configure YOUTUBE_COOKIES_FROM_BROWSER / YOUTUBE_COOKIES_FILE and restart the backend."
        )


def _download(url: str, job_dir: Path, audio_only: bool) -> tuple[Path | None, Path, str]:
    _check_rate_limit_cooldown()
    try:
        import yt_dlp
    except ImportError as exc:
        raise RuntimeError("yt-dlp is not installed; run pip install -r requirements.txt") from exc

    max_duration = int(os.getenv("YOUTUBE_MAX_DURATION_SECONDS", "10800"))

    def match_filter(info, *, incomplete=False):
        if incomplete:
            return None
        duration = int(info.get("duration") or 0)
        if duration and duration > max_duration:
            return f"Video exceeds the {max_duration // 60}-minute limit"
        if info.get("is_live"):
            return "Live streams are not supported"
        return None

    common_options = {
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "extractor_retries": 3,
        "retries": 3,
        **_cookie_options(),
    }

    # Inspect available tracks first. Requesting language patterns directly can
    # download several caption variants and quickly trigger YouTube HTTP 429.
    try:
        try:
            with yt_dlp.YoutubeDL({**common_options, "skip_download": True}) as inspector:
                metadata = inspector.extract_info(url, download=False)
        except yt_dlp.utils.DownloadError as exc:
            if "cookiesfrombrowser" not in common_options or not _is_locked_browser_cookie_error(exc):
                raise
            logger.warning(
                "Browser cookie database is locked; retrying YouTube metadata without browser cookies. "
                "Close the configured browser or use YOUTUBE_COOKIES_FILE for authenticated videos."
            )
            common_options = _without_browser_cookies(common_options)
            with yt_dlp.YoutubeDL({**common_options, "skip_download": True}) as inspector:
                metadata = inspector.extract_info(url, download=False)
    except yt_dlp.utils.DownloadError as exc:
        if "429" in str(exc) or "Too Many Requests" in str(exc):
            _mark_rate_limited()
            raise RuntimeError(
                "YouTube is rate-limiting metadata/subtitle requests (HTTP 429). "
                "Wait before retrying or configure YOUTUBE_COOKIES_FROM_BROWSER / YOUTUBE_COOKIES_FILE."
            ) from exc
        raise

    manual_tracks = metadata.get("subtitles") or {}
    automatic_tracks = metadata.get("automatic_captions") or {}
    subtitle_language = _preferred_language(manual_tracks)
    automatic_subtitle = False
    if not subtitle_language:
        subtitle_language = _preferred_language(automatic_tracks)
        automatic_subtitle = bool(subtitle_language)
    if not subtitle_language:
        raise RuntimeError("This video has no downloadable English or Vietnamese subtitles")

    output_template = str(job_dir / "youtube_video.%(ext)s")
    options = {
        **common_options,
        "outtmpl": output_template,
        "format": "bestaudio/best" if audio_only else "bestvideo[height<=1080]+bestaudio/best[height<=1080]",
        "skip_download": audio_only,
        "merge_output_format": "mp4",
        "writesubtitles": not automatic_subtitle,
        "writeautomaticsub": automatic_subtitle,
        "subtitleslangs": [subtitle_language],
        "subtitlesformat": "srt/best",
        "convertsubtitles": "srt",
        "sleep_interval_subtitles": float(os.getenv("YOUTUBE_SUBTITLE_SLEEP_SECONDS", "2")),
        "restrictfilenames": True,
        "match_filter": match_filter,
    }

    try:
        try:
            with yt_dlp.YoutubeDL(options) as downloader:
                info = downloader.extract_info(url, download=True)
        except yt_dlp.utils.DownloadError as exc:
            if "cookiesfrombrowser" not in options or not _is_locked_browser_cookie_error(exc):
                raise
            logger.warning(
                "Browser cookie database became locked; retrying YouTube download without browser cookies."
            )
            options = _without_browser_cookies(options)
            with yt_dlp.YoutubeDL(options) as downloader:
                info = downloader.extract_info(url, download=True)
        title = str(info.get("title") or "YouTube video")
    except yt_dlp.utils.DownloadError as exc:
        if "429" in str(exc) or "Too Many Requests" in str(exc):
            _mark_rate_limited()
            raise RuntimeError(
                "YouTube is rate-limiting subtitle downloads (HTTP 429). "
                "Wait before retrying or configure YOUTUBE_COOKIES_FROM_BROWSER / YOUTUBE_COOKIES_FILE."
            ) from exc
        raise

    subtitles = sorted(job_dir.glob("*.srt"))
    if not subtitles:
        raise RuntimeError("This video has no downloadable English or Vietnamese subtitles")

    video_path = None
    if not audio_only:
        candidates = [p for p in job_dir.glob("youtube_video.*") if p.suffix.lower() not in {".srt", ".vtt", ".json", ".part"}]
        if not candidates:
            raise RuntimeError("YouTube video download did not produce a media file")
        video_path = max(candidates, key=lambda p: p.stat().st_size)

    return video_path, subtitles[0], title


async def download_youtube_video(url: str, job_dir: Path, audio_only: bool) -> tuple[Path | None, Path, str]:
    validated_url = validate_youtube_url(url)
    job_dir.mkdir(parents=True, exist_ok=True)
    return await asyncio.to_thread(_download, validated_url, job_dir, audio_only)
