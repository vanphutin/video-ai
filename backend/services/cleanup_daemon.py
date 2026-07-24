import asyncio
import logging
import shutil
import time
from pathlib import Path
from core.database import get_db_connection
from config.constants import TEMP_DIR

logger = logging.getLogger("video-sub-ai")

# Absolute path to the TTS cache directory
TTS_CACHE_DIR = Path(__file__).resolve().parents[1] / "data" / "tts_cache"

async def start_cleanup_daemon():
    """Background loop to periodically cleanup temp files and old cache files"""
    logger.info("Starting background auto cleanup daemon...")
    while True:
        try:
            await perform_cleanup()
        except Exception as e:
            logger.error(f"[CLEANUP] Error in cleanup daemon: {e}", exc_info=True)
        # Run cleanup every hour (3600 seconds)
        await asyncio.sleep(3600)

async def perform_cleanup():
    logger.debug("[CLEANUP] Starting periodic cleanup of temp and cache files...")
    
    # 1. Cleanup temp/ directories
    if TEMP_DIR.exists():
        now = time.time()
        for job_dir in TEMP_DIR.iterdir():
            if job_dir.is_dir():
                job_id = job_dir.name
                
                # Check directory age (48 hours = 172800 seconds)
                try:
                    mtime = job_dir.stat().st_mtime
                    age_seconds = now - mtime
                except Exception:
                    continue
                    
                should_delete = False
                
                if age_seconds > 172800:
                    logger.info(f"[CLEANUP] Temp directory {job_dir} is older than 48 hours ({age_seconds/3600:.1f} hours). Deleting...")
                    should_delete = True
                else:
                    # Check if job is in a terminal state (completed, error, cancelled)
                    try:
                        with get_db_connection() as conn:
                            cursor = conn.cursor()
                            cursor.execute("SELECT status FROM jobs WHERE id = ?", (job_id,))
                            row = cursor.fetchone()
                            if row:
                                status = row["status"]
                                if status in ["completed", "error", "cancelled", "failed"]:
                                    logger.info(f"[CLEANUP] Job {job_id} is in terminal state '{status}'. Deleting temp directory...")
                                    should_delete = True
                    except Exception as db_err:
                        logger.error(f"[CLEANUP] Failed to query job status for {job_id}: {db_err}")
                
                if should_delete:
                    try:
                        shutil.rmtree(job_dir)
                        logger.info(f"[CLEANUP] Successfully deleted {job_dir}")
                    except Exception as err:
                        logger.error(f"[CLEANUP] Failed to delete temp directory {job_dir}: {err}")
                        
    # 2. Cleanup old TTS cache files (atime > 7 days = 604800 seconds)
    if TTS_CACHE_DIR.exists():
        now = time.time()
        deleted_count = 0
        for cache_file in TTS_CACHE_DIR.iterdir():
            if cache_file.is_file() and cache_file.suffix == ".mp3":
                try:
                    stat = cache_file.stat()
                    # Use last access time (st_atime) or last modification time if atime is not updated
                    last_access = max(stat.st_atime, stat.st_mtime)
                    age_seconds = now - last_access
                    if age_seconds > 604800:
                        cache_file.unlink()
                        deleted_count += 1
                except Exception as err:
                    logger.error(f"[CLEANUP] Failed to process/delete cache file {cache_file}: {err}")
        if deleted_count > 0:
            logger.info(f"[CLEANUP] Cleaned up {deleted_count} cached TTS files older than 7 days.")
