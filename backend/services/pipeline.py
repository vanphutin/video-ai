"""Main processing pipeline"""
import asyncio
from pathlib import Path
from typing import Optional

import json

from config.constants import (
    TEMP_DIR,
    MAX_PARALLEL_TTS_REQUESTS,
    MSG_PARSE_SRT,
    MSG_REWRITE_AI,
    MSG_VIETNAMESE_DETECTED,
    MSG_TTS_GENERATING,
    MSG_TTS_PROGRESS,
    MSG_BUILD_AUDIO,
    MSG_MERGE_VIDEO,
    MSG_COMPLETED,
    PROGRESS_PARSE_SRT,
    PROGRESS_REWRITE_AI,
    PROGRESS_TTS_START,
    PROGRESS_TTS_END,
    PROGRESS_BUILD_AUDIO,
    PROGRESS_MERGE_VIDEO,
    PROGRESS_COMPLETE,
)
from config.enums import JobStatus
from services.base import BaseService
from services.srt_parser import parse_srt
from services.audio_builder import group_subtitles, build_smooth_audio
from services.ai_rewriter import rewrite_subtitles
from services.tts_engine import generate_speech
from services.video_merger import merge_audio_video_async
from utils.progress import ProgressManager
from utils.cache import TTSCache
from utils.validators import is_vietnamese_srt
from utils.logger import logger


class ProcessingPipeline(BaseService):
    """
    Main processing pipeline - điều phối toàn bộ quá trình:
    1. Parse SRT
    2. Rewrite subtitles (optional)
    3. Generate speech
    4. Build audio
    5. Merge with video
    """

    _active_keys = {}  # idempotency_key -> job_id
    _job_semaphore = asyncio.Semaphore(2)  # Limit to 2 concurrent jobs

    @classmethod
    def get_active_job_by_key(cls, key: str, pm: ProgressManager) -> Optional[str]:
        job_id = cls._active_keys.get(key)
        if job_id:
            # Verify if the task is still registered and active
            task = pm._tasks.get(job_id)
            if task and not task.done():
                return job_id
            else:
                # Cleanup inactive job key
                cls._active_keys.pop(key, None)
        return None

    @staticmethod
    async def process(
        job_id: str,
        video_path: Optional[str],
        srt_path: str,
        progress_manager: ProgressManager,
        tts_cache: TTSCache,
        audio_only: bool = False,
        tts_engine: str = "edge",
        tts_voice: Optional[str] = None
    ):
        """
        Execute full processing pipeline.
        """
        idempotency_key = None
        srt_hash = None
        
        # Step 0: Check idempotency / duplicate submission
        try:
            import hashlib
            with open(srt_path, "rb") as f:
                srt_content = f.read()
            srt_hash = hashlib.md5(srt_content).hexdigest()
            idempotency_key = f"{srt_hash}:{tts_engine}:{tts_voice or ''}"
            
            active_job_id = ProcessingPipeline.get_active_job_by_key(idempotency_key, progress_manager)
            if active_job_id and active_job_id != job_id:
                logger.info(f"[PIPELINE] Duplicate job detected. Redirecting job {job_id} to active job {active_job_id}")
                progress_manager.register_redirect(job_id, active_job_id)
                return
                
            ProcessingPipeline._active_keys[idempotency_key] = job_id
        except Exception as hash_err:
            logger.warning(f"[PIPELINE] Failed to compute idempotency key: {hash_err}")

        # Step 0.5: Try to reuse previous completed job results to save costs
        if srt_hash:
            try:
                from core.database import get_db_connection
                import shutil
                from config.constants import TEMP_DIR
                
                past_job = None
                with get_db_connection() as conn:
                    cursor = conn.cursor()
                    cursor.execute("""
                        SELECT id FROM jobs 
                        WHERE srt_hash = ? AND tts_engine = ? AND tts_voice IS ? AND audio_only = ? AND status = 'completed'
                        ORDER BY created_at DESC LIMIT 1
                    """, (srt_hash, tts_engine, tts_voice, 1 if audio_only else 0))
                    past_job = cursor.fetchone()
                    
                if past_job:
                    past_job_id = past_job["id"]
                    past_job_dir = TEMP_DIR / past_job_id
                    target_file_name = "audio.mp3" if audio_only else "output.mp4"
                    past_target_file = past_job_dir / target_file_name
                    
                    if past_target_file.exists():
                        logger.info(f"[PIPELINE] Found matching completed past job {past_job_id}. Reusing its results for job {job_id}.")
                        
                        # Copy files from old job directory to new job directory
                        new_job_dir = TEMP_DIR / job_id
                        new_job_dir.mkdir(exist_ok=True)
                        
                        # Copy target result file
                        shutil.copy2(past_target_file, new_job_dir / target_file_name)
                        
                        # Copy learning content cache files if present
                        for cache_file in past_job_dir.glob("*.json"):
                            try:
                                shutil.copy2(cache_file, new_job_dir / cache_file.name)
                            except Exception:
                                pass
                                
                        # Update progress to completed
                        await progress_manager.update(job_id, PROGRESS_COMPLETE, MSG_COMPLETED, status=JobStatus.COMPLETED)
                        
                        if idempotency_key:
                            ProcessingPipeline._active_keys.pop(idempotency_key, None)
                        progress_manager.unregister_task(job_id)
                        return
            except Exception as reuse_err:
                logger.warning(f"[PIPELINE] Failed to reuse past job: {reuse_err}", exc_info=True)

        try:
            # Server-side queue slot wait
            await progress_manager.update(job_id, 0, "Đang chờ trong hàng đợi...", status=JobStatus.PENDING)
            
            async with ProcessingPipeline._job_semaphore:
                # Step 1: Parse SRT
                await progress_manager.update(job_id, PROGRESS_PARSE_SRT, MSG_PARSE_SRT, status=JobStatus.PROCESSING)
                subtitles = parse_srt(srt_path)
                logger.info(f"Parsed {len(subtitles)} subtitles for job {job_id}")
     
                # Group subtitles
                subtitles = group_subtitles(subtitles, max_words=50)
                for i, sub in enumerate(subtitles, start=1):
                    sub["index"] = i
                logger.debug(f"Grouped to {len(subtitles)} subtitle groups for job {job_id}")
     
                # Check cancellation
                status_data = progress_manager.get_status(job_id)
                if status_data and status_data.get("status") == JobStatus.CANCELLED.value:
                    logger.info(f"Job {job_id} cancelled by user before AI rewrite")
                    return
     
                # Step 2: Rewrite subtitles with AI (or load cached translation)
                rewritten = None
                job_dir = TEMP_DIR / job_id
                translated_path = job_dir / "subtitles_translated.json"
                if translated_path.exists():
                    try:
                        with open(translated_path, "r", encoding="utf-8") as f:
                            rewritten = json.load(f)
                        logger.info(f"[PIPELINE] Reusing cached translated subtitles from {translated_path}")
                    except Exception as load_err:
                        logger.warning(f"[PIPELINE] Failed to load cached translated subtitles: {load_err}")
                
                if rewritten is None:
                    is_vietnamese = is_vietnamese_srt(srt_path)
                    if is_vietnamese:
                        await progress_manager.update(job_id, PROGRESS_REWRITE_AI, MSG_VIETNAMESE_DETECTED)
                        rewritten = subtitles
                        logger.info(f"Vietnamese subtitles detected for job {job_id} - skipping rewrite")
                    else:
                        await progress_manager.update(job_id, PROGRESS_REWRITE_AI, MSG_REWRITE_AI)
                        try:
                            rewritten = await rewrite_subtitles(subtitles, progress_manager, job_id)
                            logger.info(f"Subtitles rewritten for job {job_id}")
                        except Exception as e:
                            logger.error(f"AI rewrite failed for job {job_id}: {e}")
                            rewritten = subtitles
                        
                        # Save translated subtitles to disk for subsequent voice changes
                        try:
                            job_dir.mkdir(exist_ok=True)
                            with open(translated_path, "w", encoding="utf-8") as f:
                                json.dump(rewritten, f, ensure_ascii=False, indent=2)
                            logger.info(f"[PIPELINE] Saved translated subtitles cache to {translated_path}")
                        except Exception as save_err:
                            logger.warning(f"[PIPELINE] Failed to save translated subtitles cache: {save_err}")
     
                # Check cancellation
                status_data = progress_manager.get_status(job_id)
                if status_data and status_data.get("status") == JobStatus.CANCELLED.value:
                    logger.info(f"Job {job_id} cancelled by user before TTS generation")
                    return
     
                # Step 3: Generate speech (parallel TTS)
                await progress_manager.update(job_id, PROGRESS_TTS_START, MSG_TTS_GENERATING)
                logger.info(f"Starting TTS generation for job {job_id}")
     
                semaphore = asyncio.Semaphore(MAX_PARALLEL_TTS_REQUESTS)
     
                async def tts_task(sub):
                    async with semaphore:
                        try:
                            audio = await generate_speech(sub["text"], tts_cache, tts_engine, tts_voice)
                            return {
                                "audio": audio,
                                "start_ms": sub["start_ms"],
                                "end_ms": sub["end_ms"]
                            }
                        except Exception as tts_err:
                            logger.error(f"TTS generation failed for segment index {sub.get('index')}: {tts_err}")
                            # Fallback: create silent audio segment for the duration of the subtitle
                            duration_ms = max(50, int(sub["end_ms"]) - int(sub["start_ms"]))
                            from pydub import AudioSegment
                            silent_audio = AudioSegment.silent(duration=duration_ms)
                            return {
                                "audio": silent_audio,
                                "start_ms": sub["start_ms"],
                                "end_ms": sub["end_ms"]
                            }
    
                tasks = [tts_task(sub) for sub in rewritten]
                audio_segments = []
                completed = 0
                total = len(tasks)
    
                for coro in asyncio.as_completed(tasks):
                    # Check cancellation
                    status_data = progress_manager.get_status(job_id)
                    if status_data and status_data.get("status") == JobStatus.CANCELLED.value:
                        logger.info(f"Job {job_id} cancelled by user during TTS generation")
                        return
    
                    segment = await coro
                    audio_segments.append(segment)
                    completed += 1
                    
                    progress = PROGRESS_TTS_START + int((completed / total) * (PROGRESS_TTS_END - PROGRESS_TTS_START))
                    await progress_manager.update(
                        job_id,
                        progress,
                        MSG_TTS_PROGRESS.format(completed, total)
                    )
    
                logger.info(f"TTS generation completed for job {job_id}: {len(audio_segments)} segments")
    
                # Check cancellation
                status_data = progress_manager.get_status(job_id)
                if status_data and status_data.get("status") == JobStatus.CANCELLED.value:
                    logger.info(f"Job {job_id} cancelled by user before building audio")
                    return
    
                # Step 4: Build final audio
                await progress_manager.update(job_id, PROGRESS_BUILD_AUDIO, MSG_BUILD_AUDIO)
                job_dir = Path(srt_path).parent
                
                if audio_only:
                    audio_path = str(job_dir / "audio.mp3")
                    await asyncio.to_thread(build_smooth_audio, audio_segments, audio_path)
                    logger.info(f"Audio built for job {job_id}: {audio_path}")
                    
                    await progress_manager.update(job_id, PROGRESS_COMPLETE, MSG_COMPLETED, status=JobStatus.COMPLETED)
                else:
                    audio_path = str(job_dir / "audio.wav")
                    await asyncio.to_thread(build_smooth_audio, audio_segments, audio_path)
                    logger.info(f"Audio built for job {job_id}: {audio_path}")
    
                    # Check cancellation
                    status_data = progress_manager.get_status(job_id)
                    if status_data and status_data.get("status") == JobStatus.CANCELLED.value:
                        logger.info(f"Job {job_id} cancelled by user before video merge")
                        return
    
                    # Step 5: Merge video
                    await progress_manager.update(job_id, PROGRESS_MERGE_VIDEO, MSG_MERGE_VIDEO)
                    output_path = str(job_dir / "output.mp4")
                    await merge_audio_video_async(video_path, audio_path, output_path)
                    logger.info(f"Video merged for job {job_id}: {output_path}")
    
                    await progress_manager.update(job_id, PROGRESS_COMPLETE, MSG_COMPLETED, status=JobStatus.COMPLETED)

        except asyncio.CancelledError:
            logger.info(f"Job {job_id} task was cancelled via asyncio.Task.cancel()")
            await progress_manager.update(job_id, 0, "Tiến trình đã bị hủy bởi người dùng", status=JobStatus.CANCELLED)
            raise
        except Exception as e:
            # Re-check if this error was just side-effect of cancel
            status_data = progress_manager.get_status(job_id)
            if status_data and status_data.get("status") == JobStatus.CANCELLED.value:
                logger.info(f"Job {job_id} pipeline exception suppressed due to user cancellation")
                return
            logger.error(f"Pipeline error for job {job_id}: {e}", exc_info=True)
            await progress_manager.update(job_id, 0, f"Error: {str(e)}", status=JobStatus.ERROR)
        finally:
            if idempotency_key:
                ProcessingPipeline._active_keys.pop(idempotency_key, None)
            progress_manager.unregister_task(job_id)

    async def execute(self, *args, **kwargs):
        """Not used - use static process() method"""
        pass
