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
from services.ai_rewriter import PROMPT_VERSION, rewrite_subtitles
from services.it_term_discovery import GLOSSARY_VERSION, compute_terms_hash, detect_terms_local
from services.tts_engine import detect_language, generate_speech
from services.video_merger import merge_audio_video_async
from utils.progress import ProgressManager
from utils.cache import TTSCache
from utils.validators import is_vietnamese_srt
from utils.logger import logger


def _extract_translated_subtitles(payload):
    """Support both legacy list cache and new metadata-wrapped cache."""
    if isinstance(payload, dict):
        subtitles = payload.get("subtitles")
        metadata = payload.get("metadata", {})
        return subtitles if isinstance(subtitles, list) else None, metadata if isinstance(metadata, dict) else {}
    if isinstance(payload, list):
        return payload, {}
    return None, {}


def _looks_vietnamese_subtitles(subtitles, limit: int = 10) -> bool:
    sample = " ".join([str(sub.get("text", "")) for sub in subtitles[:limit]])
    if not sample.strip():
        return False
    return detect_language(sample) == "vi"


def _source_srt_is_vietnamese(srt_path: str, subtitles) -> bool:
    if is_vietnamese_srt(srt_path):
        return True
    return _looks_vietnamese_subtitles(subtitles, limit=15)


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
        tts_voice: Optional[str] = None,
        allow_tts_fallback: bool = True,
        force_tts_regenerate: bool = False,
        reuse_completed_result: bool = True,
        strict_tts_errors: bool = False,
        bg_volume: float = 0.0,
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
        if srt_hash and reuse_completed_result:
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
                        can_reuse_past_job = True
                        if not is_vietnamese_srt(srt_path):
                            past_translated_path = past_job_dir / "subtitles_translated.json"
                            can_reuse_past_job = False
                            if past_translated_path.exists():
                                try:
                                    with open(past_translated_path, "r", encoding="utf-8") as f:
                                        past_payload = json.load(f)
                                    past_translated, past_metadata = _extract_translated_subtitles(past_payload)
                                    can_reuse_past_job = (
                                        bool(past_translated)
                                        and past_metadata.get("prompt_version") == PROMPT_VERSION
                                        and _looks_vietnamese_subtitles(past_translated)
                                    )
                                except Exception as validate_err:
                                    logger.warning(
                                        f"[PIPELINE] Could not validate past job {past_job_id} translation cache: {validate_err}"
                                    )

                        if not can_reuse_past_job:
                            logger.warning(
                                f"[PIPELINE] Skipping past job reuse for {past_job_id}; "
                                "translated subtitles are missing or do not look Vietnamese."
                            )
                            past_job = None
                            past_target_file = None

                    if past_target_file and past_target_file.exists():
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
                translation_metadata = {}
                source_is_vietnamese = _source_srt_is_vietnamese(srt_path, subtitles)
                job_dir = TEMP_DIR / job_id
                translated_path = job_dir / "subtitles_translated.json"
                if translated_path.exists():
                    try:
                        with open(translated_path, "r", encoding="utf-8") as f:
                            payload = json.load(f)
                        rewritten, translation_metadata = _extract_translated_subtitles(payload)
                        if not source_is_vietnamese:
                            if translation_metadata.get("prompt_version") != PROMPT_VERSION:
                                logger.warning(
                                    f"[PIPELINE] Ignoring cached translated subtitles for job {job_id} "
                                    f"because prompt_version is not {PROMPT_VERSION}."
                                )
                                rewritten = None
                            elif not rewritten or not _looks_vietnamese_subtitles(rewritten):
                                logger.warning(
                                    f"[PIPELINE] Ignoring cached translated subtitles for job {job_id} "
                                    "because they still look like source English."
                                )
                                rewritten = None
                        if rewritten is not None:
                            logger.info(f"[PIPELINE] Reusing cached translated subtitles from {translated_path}")
                    except Exception as load_err:
                        logger.warning(f"[PIPELINE] Failed to load cached translated subtitles: {load_err}")
                
                if rewritten is None:
                    if source_is_vietnamese:
                        await progress_manager.update(job_id, PROGRESS_REWRITE_AI, MSG_VIETNAMESE_DETECTED)
                        rewritten = subtitles
                        local_glossary = detect_terms_local(
                            Path(video_path).name if video_path else Path(srt_path).name,
                            subtitles,
                        )
                        local_glossary["terms_hash"] = compute_terms_hash(local_glossary.get("preserved_terms", []))
                        translation_metadata = {
                            "provider": "local",
                            "model": "local-term-discovery",
                            "prompt_version": PROMPT_VERSION,
                            "glossary_version": GLOSSARY_VERSION,
                            "source_hash": local_glossary.get("source_hash"),
                            "terms_hash": local_glossary.get("terms_hash"),
                            "source_lang": "vi",
                            "target_lang": "vi",
                            "detected_terms": local_glossary.get("detected_terms", []),
                            "preserved_terms": local_glossary.get("preserved_terms", []),
                            "context_rules_applied": local_glossary.get("context_rules", {}),
                            "validation_warnings": [],
                            "validated": True,
                        }
                        logger.info(f"Vietnamese subtitles detected for job {job_id} - skipping rewrite")
                    else:
                        await progress_manager.update(job_id, PROGRESS_REWRITE_AI, MSG_REWRITE_AI)
                        try:
                            rewritten_result = await rewrite_subtitles(subtitles, progress_manager, job_id)
                            if isinstance(rewritten_result, tuple):
                                rewritten, translation_metadata = rewritten_result
                            else:
                                rewritten = rewritten_result
                                translation_metadata = {}
                            logger.info(f"Subtitles rewritten for job {job_id}")
                        except Exception as e:
                            logger.error(f"AI rewrite failed for job {job_id}: {e}")
                            raise RuntimeError(
                                "AI translation failed, so the job was stopped before TTS to avoid generating English audio."
                            ) from e

                        if not _looks_vietnamese_subtitles(rewritten):
                            raise RuntimeError(
                                "AI translation output still looks like English; stopped before TTS to avoid wrong audio."
                            )
                        
                        # Save translated subtitles to disk for subsequent voice changes
                        try:
                            job_dir.mkdir(exist_ok=True)
                            translation_payload = {
                                "metadata": {
                                    **translation_metadata,
                                    "validated": True,
                                },
                                "subtitles": rewritten,
                            }
                            with open(translated_path, "w", encoding="utf-8") as f:
                                json.dump(translation_payload, f, ensure_ascii=False, indent=2)
                            logger.info(f"[PIPELINE] Saved translated subtitles cache to {translated_path}")
                        except Exception as save_err:
                            logger.warning(f"[PIPELINE] Failed to save translated subtitles cache: {save_err}")

                if not isinstance(translation_metadata, dict):
                    translation_metadata = {}
                if not translation_metadata.get("preserved_terms"):
                    local_glossary = detect_terms_local(
                        Path(video_path).name if video_path else Path(srt_path).name,
                        rewritten or subtitles,
                    )
                    translation_metadata.update({
                        "glossary_version": GLOSSARY_VERSION,
                        "source_hash": local_glossary.get("source_hash"),
                        "terms_hash": compute_terms_hash(local_glossary.get("preserved_terms", [])),
                        "detected_terms": local_glossary.get("detected_terms", []),
                        "preserved_terms": local_glossary.get("preserved_terms", []),
                        "context_rules_applied": local_glossary.get("context_rules", {}),
                    })
     
                # Check cancellation
                status_data = progress_manager.get_status(job_id)
                if status_data and status_data.get("status") == JobStatus.CANCELLED.value:
                    logger.info(f"Job {job_id} cancelled by user before TTS generation")
                    return
     
                # Step 3: Generate speech (parallel TTS)
                await progress_manager.update(job_id, PROGRESS_TTS_START, MSG_TTS_GENERATING)
                logger.info(f"Starting TTS generation for job {job_id}")
     
                semaphore = asyncio.Semaphore(MAX_PARALLEL_TTS_REQUESTS)
                preserved_terms = translation_metadata.get("preserved_terms", []) if isinstance(translation_metadata, dict) else []
     
                async def tts_task(sub):
                    async with semaphore:
                        status_data = progress_manager.get_status(job_id)
                        if status_data and status_data.get("status") == JobStatus.CANCELLED.value:
                            raise asyncio.CancelledError()

                        try:
                            audio = await generate_speech(
                                sub["text"],
                                tts_cache,
                                tts_engine,
                                tts_voice,
                                allow_fallback=allow_tts_fallback,
                                force_regenerate=force_tts_regenerate,
                                preserved_terms=preserved_terms,
                            )
                            return {
                                "audio": audio,
                                "start_ms": sub["start_ms"],
                                "end_ms": sub["end_ms"]
                            }
                        except Exception as tts_err:
                            logger.error(f"TTS generation failed for segment index {sub.get('index')}: {tts_err}")
                            if strict_tts_errors:
                                raise
                            # Fallback: create silent audio segment for the duration of the subtitle
                            duration_ms = max(50, int(sub["end_ms"]) - int(sub["start_ms"]))
                            from pydub import AudioSegment
                            silent_audio = AudioSegment.silent(duration=duration_ms)
                            return {
                                "audio": silent_audio,
                                "start_ms": sub["start_ms"],
                                "end_ms": sub["end_ms"]
                            }
    
                tasks = [asyncio.create_task(tts_task(sub)) for sub in rewritten]
                audio_segments = []
                completed = 0
                total = len(tasks)

                try:
                    for coro in asyncio.as_completed(tasks):
                        # Check cancellation before waiting for the next completed segment.
                        status_data = progress_manager.get_status(job_id)
                        if status_data and status_data.get("status") == JobStatus.CANCELLED.value:
                            logger.info(f"Job {job_id} cancelled by user during TTS generation")
                            for task in tasks:
                                if not task.done():
                                    task.cancel()
                            await asyncio.gather(*tasks, return_exceptions=True)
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
                except asyncio.CancelledError:
                    logger.info(f"Job {job_id} cancellation requested; cancelling pending TTS segment tasks")
                    for task in tasks:
                        if not task.done():
                            task.cancel()
                    await asyncio.gather(*tasks, return_exceptions=True)
                    raise
    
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

                    if bg_volume > 0.0 and video_path and Path(video_path).exists():
                        try:
                            logger.info(f"[PIPELINE] Mixing background audio from original video with volume {bg_volume}")
                            await progress_manager.update(job_id, PROGRESS_BUILD_AUDIO + 1, "Đang trộn âm thanh gốc...")
                            
                            orig_audio_path = str(job_dir / "original_audio.wav")
                            extract_cmd = [
                                "-i", video_path,
                                "-vn", "-acodec", "pcm_s16le", "-y", orig_audio_path
                            ]
                            
                            # Extract original audio from video
                            process = await asyncio.create_subprocess_exec(
                                "ffmpeg", *extract_cmd,
                                stdout=asyncio.subprocess.PIPE,
                                stderr=asyncio.subprocess.PIPE
                            )
                            await process.communicate()
                            
                            if Path(orig_audio_path).exists():
                                mixed_audio_path = str(job_dir / "mixed_audio.wav")
                                bg_vol_clamped = max(0.0001, min(bg_volume, 1.0))
                                mix_cmd = [
                                    "-i", orig_audio_path,
                                    "-i", audio_path,
                                    "-filter_complex", f"[0:a]volume={bg_vol_clamped}[bg];[bg][1:a]amix=inputs=2:duration=first:dropout_transition=2[mixed]",
                                    "-map", "[mixed]",
                                    "-acodec", "pcm_s16le", "-y",
                                    mixed_audio_path
                                ]
                                
                                process = await asyncio.create_subprocess_exec(
                                    "ffmpeg", *mix_cmd,
                                    stdout=asyncio.subprocess.PIPE,
                                    stderr=asyncio.subprocess.PIPE
                                )
                                await process.communicate()
                                
                                if Path(mixed_audio_path).exists():
                                    if Path(audio_path).exists():
                                        Path(audio_path).unlink()
                                    import shutil
                                    shutil.move(mixed_audio_path, audio_path)
                                    logger.info(f"[PIPELINE] Audio mixed successfully using FFmpeg: {audio_path}")
                                    
                                if Path(orig_audio_path).exists():
                                    Path(orig_audio_path).unlink()
                        except Exception as mix_err:
                            logger.error(f"[PIPELINE] Background audio mixing failed: {mix_err}", exc_info=True)
    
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
