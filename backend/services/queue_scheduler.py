import asyncio
import json
import logging
from pathlib import Path
from typing import Optional

from utils.progress import progress_manager
from utils.cache import TTSCache
from repositories.job_repository import JobRepository
from services.pipeline import ProcessingPipeline
from config.constants import TEMP_DIR
from core.database import get_db_connection

logger = logging.getLogger("video-sub-ai")
job_repository = JobRepository(TEMP_DIR)
tts_cache = TTSCache()

# Maximum concurrent processing tasks allowed
MAX_CONCURRENT_JOBS = 2

async def start_queue_scheduler():
    """Background task to poll and schedule pending jobs from the database"""
    logger.info("Starting background DB-backed queue scheduler...")
    while True:
        try:
            # Check how many tasks are currently active in the ProgressManager
            active_count = len(progress_manager._tasks)
            if active_count < MAX_CONCURRENT_JOBS:
                job_id = await asyncio.to_thread(get_and_lock_next_pending_job)
                if job_id:
                    logger.info(f"[SCHEDULER] Found and locked pending job: {job_id}")
                    # Start task in background
                    asyncio.create_task(run_queued_job(job_id))
            
        except Exception as e:
            logger.error(f"[SCHEDULER] Error in scheduler loop: {e}", exc_info=True)
            
        await asyncio.sleep(1.0)

def get_and_lock_next_pending_job() -> Optional[str]:
    """Atomically fetch and lock the oldest pending job from SQLite"""
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT id FROM jobs 
                WHERE status = 'pending' 
                ORDER BY created_at ASC 
                LIMIT 1
            """)
            row = cursor.fetchone()
            if not row:
                return None
            job_id = row["id"]
            
            # Transition to processing state
            cursor.execute("""
                UPDATE jobs 
                SET status = 'processing', message = 'Bắt đầu xử lý...', updated_at = CURRENT_TIMESTAMP
                WHERE id = ? AND status = 'pending'
            """, (job_id,))
            conn.commit()
            
            if cursor.rowcount > 0:
                return job_id
    except Exception as e:
        logger.error(f"[SCHEDULER] Failed to query/lock pending job: {e}")
    return None

async def run_queued_job(job_id: str):
    """Run the queued job according to its mode and stored request parameters"""
    try:
        # Load request_params from database
        request_params_raw = None
        mode = "upload"
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT mode, request_params FROM jobs WHERE id = ?", (job_id,))
            row = cursor.fetchone()
            if row:
                mode = row["mode"]
                request_params_raw = row["request_params"]
                
        metadata = job_repository.load_metadata(job_id)
        if not metadata:
            logger.error(f"[SCHEDULER] Metadata not found for locked job {job_id}")
            await progress_manager.update(job_id, 0, "Không tìm thấy siêu dữ liệu công việc", status="error")
            return
            
        if mode == "youtube":
            from services.youtube_downloader import download_youtube_video

            params = json.loads(request_params_raw or "{}")
            await progress_manager.update(job_id, 2, "Đang tải video và phụ đề từ YouTube...", status="processing")
            video_path, srt_path, title = await download_youtube_video(
                params.get("url", ""),
                TEMP_DIR / job_id,
                metadata.audio_only,
            )
            metadata.video_path = str(video_path) if video_path else None
            metadata.srt_path = str(srt_path)
            metadata.video_filename = title
            metadata.srt_filename = srt_path.name
            job_repository.save_metadata(job_id, metadata, status="processing", request_params=request_params_raw)

            task = asyncio.create_task(
                ProcessingPipeline.process(
                    job_id=job_id,
                    video_path=metadata.video_path,
                    srt_path=metadata.srt_path,
                    progress_manager=progress_manager,
                    tts_cache=tts_cache,
                    audio_only=metadata.audio_only,
                    tts_engine=metadata.tts_engine,
                    tts_voice=metadata.tts_voice,
                    bg_volume=metadata.bg_volume,
                )
            )
            progress_manager.register_task(job_id, task)
            await task
        elif mode == "drive":
            # Lazy import to avoid circular dependency
            from routers.drive import process_drive_job
            
            params = {}
            if request_params_raw:
                try:
                    params = json.loads(request_params_raw)
                except Exception as ex:
                    logger.error(f"[SCHEDULER] Failed to parse request_params for job {job_id}: {ex}")
            
            video_id_or_url = params.get("video_id_or_url", "")
            srt_id_or_url = params.get("srt_id_or_url", "")
            source_type = params.get("source_type", "explorer")
            
            # Start drive job execution
            task = asyncio.create_task(
                process_drive_job(
                    job_id=job_id,
                    video_id_or_url=video_id_or_url,
                    srt_id_or_url=srt_id_or_url,
                    source_type=source_type,
                    pm=progress_manager,
                    audio_only=metadata.audio_only,
                    tts_engine=metadata.tts_engine,
                    tts_voice=metadata.tts_voice,
                    bg_volume=metadata.bg_volume
                )
            )
            progress_manager.register_task(job_id, task)
            await task
        else:
            # Upload mode
            task = asyncio.create_task(
                ProcessingPipeline.process(
                    job_id=job_id,
                    video_path=metadata.video_path,
                    srt_path=metadata.srt_path,
                    progress_manager=progress_manager,
                    tts_cache=tts_cache,
                    audio_only=metadata.audio_only,
                    tts_engine=metadata.tts_engine,
                    tts_voice=metadata.tts_voice,
                    bg_volume=metadata.bg_volume,
                )
            )
            progress_manager.register_task(job_id, task)
            await task
            
    except asyncio.CancelledError:
        logger.info(f"[SCHEDULER] Job {job_id} was cancelled")
    except Exception as e:
        logger.error(f"[SCHEDULER] Error processing job {job_id}: {e}", exc_info=True)
        await progress_manager.update(job_id, 0, f"Lỗi hệ thống: {str(e)}", status="error")
