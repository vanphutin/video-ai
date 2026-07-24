from pathlib import Path
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
import json
import sqlite3
from pydantic import BaseModel
from config.constants import TEMP_DIR
from core.exceptions import JobNotFoundException, JobNotCompletedException, FileNotReadyException
from repositories.job_repository import JobRepository
from utils.progress import progress_manager
from utils.logger import logger

router = APIRouter(prefix="/api", tags=["processing"])

class PaymentRequest(BaseModel):
    user_id: str
    amount: float
    idempotency_key: str

# Dependencies
job_repository = JobRepository(TEMP_DIR)


@router.get("/events/{job_id}", name="SSE Progress Stream")
async def sse_progress(job_id: str):
    """
    Subscribe to job progress updates via Server-Sent Events (SSE).
    
    - **job_id**: Job ID to monitor
    """
    logger.debug(f"Client subscribed to progress for job {job_id}")
    
    async def event_stream():
        # First, yield current status if available
        status = progress_manager.get_status(job_id)
        if not status:
            metadata = job_repository.load_metadata(job_id)
            if metadata:
                status = {
                    "job_id": job_id,
                    "percent": 100,
                    "message": "Completed",
                    "status": "completed"
                }
        
        if status:
            yield f"data: {json.dumps(status)}\n\n"
            if status.get("status") in ("completed", "error", "cancelled"):
                return
                
        async for progress in progress_manager.subscribe(job_id):
            yield f"data: {json.dumps(progress)}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@router.get("/status/{job_id}", name="Get Job Status")
async def get_status(job_id: str):
    """
    Get current status and progress of a job.
    
    - **job_id**: Job ID to check
    """
    logger.debug(f"Checking status for job {job_id}")
    
    status = progress_manager.get_status(job_id)
    if not status:
        metadata = job_repository.load_metadata(job_id)
        if metadata:
            status = {
                "job_id": job_id,
                "percent": 100,
                "message": "Completed",
                "status": "completed",
                "audio_only": metadata.audio_only
            }
        else:
            raise JobNotFoundException(job_id)
    else:
        # Load metadata to get audio_only flag
        metadata = job_repository.load_metadata(job_id)
        if metadata:
            status["audio_only"] = metadata.audio_only

    return status


@router.post("/cancel/{job_id}", name="Cancel Job")
async def cancel_job(job_id: str):
    """
    Cancel a running job.
    
    - **job_id**: Job ID to cancel
    """
    logger.info(f"Received cancel request for job {job_id}")
    status = progress_manager.get_status(job_id)
    if not status:
        # Check metadata
        metadata = job_repository.load_metadata(job_id)
        if not metadata:
            raise JobNotFoundException(job_id)
        return JSONResponse(
            status_code=400,
            content={"error": "Công việc đã kết thúc hoặc không chạy", "status": "completed"}
        )

    current_status = status.get("status")
    if current_status not in ["processing", "pending"]:
        return JSONResponse(
            status_code=400,
            content={"error": "Công việc không ở trạng thái đang xử lý", "status": current_status}
        )

    await progress_manager.cancel(job_id)
    logger.info(f"Job {job_id} has been set to cancelled")
    return {"status": "success", "message": "Tiến trình đã được hủy thành công!"}


@router.get("/download/{job_id}", name="Download Result")
async def download_result(job_id: str):
    """
    Download the processed video or audio file.
    
    - **job_id**: Job ID to download
    """
    logger.debug(f"Downloading result for job {job_id}")
    
    job_dir = TEMP_DIR / job_id
    
    # Load metadata
    metadata = job_repository.load_metadata(job_id)
    if not metadata:
        raise JobNotFoundException(job_id)
    
    audio_only = metadata.audio_only
    output_mp4 = job_dir / "output.mp4"
    audio_mp3 = job_dir / "audio.mp3"

    if audio_only:
        if not audio_mp3.exists():
            raise FileNotReadyException("Audio")
        
        logger.info(f"Downloading audio for job {job_id}")
        return FileResponse(
            audio_mp3,
            media_type="audio/mpeg",
            filename=f"audio_{job_id}.mp3"
        )

    if not output_mp4.exists():
        raise FileNotReadyException("Video")

    logger.info(f"Downloading video for job {job_id}")
    return FileResponse(
        output_mp4,
        media_type="video/mp4",
        filename=f"dubbed_{job_id}.mp4"
    )


@router.get("/jobs/{job_id}/translation-preview", name="Get Translation Preview")
async def get_translation_preview(job_id: str):
    """Return the first source/output translation samples for debugging before TTS."""
    job_dir = TEMP_DIR / job_id
    preview_path = job_dir / "translation_preview.json"
    if not preview_path.exists():
        return JSONResponse(
            status_code=404,
            content={"error": "Translation preview is not available for this job yet."}
        )

    try:
        with open(preview_path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        logger.error(f"Failed to read translation preview for job {job_id}: {e}")
        return JSONResponse(status_code=500, content={"error": "Failed to read translation preview"})


@router.get("/history", name="Get Job History")
async def get_history():
    """Get all job histories from SQLite database"""
    from core.database import get_db_connection
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM jobs ORDER BY created_at DESC")
            rows = cursor.fetchall()
            history = []
            for r in rows:
                history.append({
                    "id": r["id"],
                    "status": r["status"],
                    "progress": r["percent"],
                    "message": r["message"],
                    "name": r["srt_filename"] or r["video_filename"] or "Dự án lồng tiếng",
                    "date": r["created_at"],
                    "audio_only": bool(r["audio_only"]),
                    "tts_engine": r["tts_engine"],
                    "tts_voice": r["tts_voice"]
                })
            return history
    except Exception as e:
        logger.error(f"Failed to fetch job history: {e}")
        return JSONResponse(status_code=500, content={"error": "Failed to fetch history"})


@router.post("/payment", name="Process Payment")
async def process_payment(request: PaymentRequest):
    """
    Simulate payment processing with strict ACID and idempotency checks.
    """
    from core.database import get_db_connection
    import uuid
    
    # 1. Check idempotency key first to prevent double submit
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM payments WHERE idempotency_key = ?", (request.idempotency_key,))
            existing = cursor.fetchone()
            if existing:
                logger.info(f"Duplicate payment request detected for key: {request.idempotency_key}")
                return {
                    "status": "success",
                    "payment_id": existing["id"],
                    "message": "Giao dịch trùng lặp, trả về kết quả trước đó.",
                    "amount": existing["amount"],
                    "is_duplicate": True
                }
    except Exception as e:
        logger.error(f"Error checking idempotency: {e}")
        return JSONResponse(status_code=500, content={"error": "Error checking idempotency"})

    # 2. Process transaction
    payment_id = f"pay_{uuid.uuid4().hex[:12]}"
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO payments (id, user_id, amount, status, idempotency_key)
                VALUES (?, ?, ?, 'completed', ?)
            """, (payment_id, request.user_id, request.amount, request.idempotency_key))
            conn.commit()
            
        logger.info(f"Payment successful: {payment_id} for user {request.user_id}")
        return {
            "status": "success",
            "payment_id": payment_id,
            "message": "Giao dịch thanh toán thành công!",
            "amount": request.amount,
            "is_duplicate": False
        }
    except sqlite3.IntegrityError:
        logger.warning(f"IntegrityError on payment. Double payment prevented.")
        try:
            with get_db_connection() as conn:
                cursor = conn.cursor()
                cursor.execute("SELECT * FROM payments WHERE idempotency_key = ?", (request.idempotency_key,))
                existing = cursor.fetchone()
                if existing:
                    return {
                        "status": "success",
                        "payment_id": existing["id"],
                        "message": "Giao dịch trùng lặp, trả về kết quả trước đó.",
                        "amount": existing["amount"],
                        "is_duplicate": True
                    }
        except Exception:
            pass
        return JSONResponse(status_code=409, content={"error": "Giao dịch đang được xử lý"})
    except Exception as e:
        logger.error(f"Payment transaction failed, rolled back: {e}")
        return JSONResponse(status_code=500, content={"error": "Giao dịch thất bại"})


@router.delete("/jobs/{job_id}", name="Delete Job")
async def delete_job(job_id: str):
    """Delete a job record from SQLite database and its temporary files"""
    from core.database import get_db_connection
    from services.audio_builder import group_subtitles
    from services.srt_parser import parse_srt
    from services.tts_engine import delete_tts_cache_entries
    import shutil
    try:
        metadata = job_repository.load_metadata(job_id)
        job_dir = TEMP_DIR / job_id
        tts_cache_cleanup = {"keys": 0, "files": 0}

        if metadata:
            tts_texts = []
            preserved_terms = []
            translated_path = job_dir / "subtitles_translated.json"
            if translated_path.exists():
                try:
                    with open(translated_path, "r", encoding="utf-8") as f:
                        translated_payload = json.load(f)
                    if isinstance(translated_payload, dict):
                        metadata_payload = translated_payload.get("metadata", {})
                        if isinstance(metadata_payload, dict):
                            preserved_terms = metadata_payload.get("preserved_terms", []) or []
                        translated_subtitles = translated_payload.get("subtitles", [])
                    else:
                        translated_subtitles = translated_payload
                    if not isinstance(translated_subtitles, list):
                        translated_subtitles = []
                    tts_texts = [
                        str(sub.get("text", "")).strip()
                        for sub in translated_subtitles
                        if sub.get("text")
                    ]
                except Exception as cache_read_err:
                    logger.warning(f"Failed to read translated subtitles for cache cleanup on job {job_id}: {cache_read_err}")

            if not tts_texts and metadata.srt_path and Path(metadata.srt_path).exists():
                try:
                    source_subtitles = group_subtitles(parse_srt(metadata.srt_path), max_words=50)
                    tts_texts = [
                        str(sub.get("text", "")).strip()
                        for sub in source_subtitles
                        if sub.get("text")
                    ]
                except Exception as srt_read_err:
                    logger.warning(f"Failed to read source subtitles for cache cleanup on job {job_id}: {srt_read_err}")

            if tts_texts:
                try:
                    tts_cache_cleanup = delete_tts_cache_entries(
                        tts_texts,
                        metadata.tts_engine or "edge",
                        metadata.tts_voice,
                        preserved_terms
                    )
                except Exception as cache_delete_err:
                    logger.warning(f"Failed to delete TTS cache for job {job_id}: {cache_delete_err}")

        # Delete from DB
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("DELETE FROM jobs WHERE id = ?", (job_id,))
            conn.commit()
            
        # Delete temporary folder
        if job_dir.exists():
            shutil.rmtree(job_dir)
            
        logger.info(
            f"Deleted job {job_id}, folder, and TTS cache "
            f"({tts_cache_cleanup['files']} disk files, {tts_cache_cleanup['keys']} RAM keys)"
        )
        return {
            "status": "success",
            "message": "Dự án đã được xóa thành công",
            "tts_cache_deleted": tts_cache_cleanup
        }
    except Exception as e:
        logger.error(f"Failed to delete job {job_id}: {e}")
        return JSONResponse(status_code=500, content={"error": "Lỗi khi xóa dự án"})


class KVRequest(BaseModel):
    key: str
    value: str


@router.get("/kv", name="Get All KV Store")
async def get_all_kv():
    """Retrieve all stored key-value pairs from database"""
    from core.database import get_db_connection
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT key, value FROM key_value_store")
            rows = cursor.fetchall()
            return {row["key"]: row["value"] for row in rows}
    except Exception as e:
        logger.error(f"Failed to fetch key-value store: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})


@router.post("/kv", name="Set KV Pair")
async def set_kv(request: KVRequest):
    """Save or update a key-value pair in database"""
    from core.database import get_db_connection
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO key_value_store (key, value, updated_at)
                VALUES (?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(key) DO UPDATE SET
                    value=excluded.value,
                    updated_at=CURRENT_TIMESTAMP
            """, (request.key, request.value))
            conn.commit()
        return {"status": "success", "message": f"Saved key '{request.key}' successfully"}
    except Exception as e:
        logger.error(f"Failed to save key-value: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})


@router.delete("/kv/{key}", name="Delete KV Key")
async def delete_kv(key: str):
    """Delete a key-value pair from database"""
    from core.database import get_db_connection
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("DELETE FROM key_value_store WHERE key = ?", (key,))
            conn.commit()
        return {"status": "success", "message": f"Deleted key '{key}'"}
    except Exception as e:
        logger.error(f"Failed to delete key-value: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})


from typing import Optional

class ChangeVoiceRequest(BaseModel):
    tts_engine: str
    tts_voice: Optional[str] = None


def validate_tts_voice(engine: str, voice: Optional[str]) -> Optional[str]:
    engine = (engine or "").strip().lower()
    voice = (voice or "").strip() or None

    valid_voices = {
        "azure": {"vi-VN-NamMinhNeural", "vi-VN-HoaiMyNeural", "en-US-EmmaNeural", "en-US-BrianNeural"},
        "edge": {"vi-VN-NamMinhNeural", "vi-VN-HoaiMyNeural", "en-US-EmmaNeural", "en-US-BrianNeural"},
        "openai": {"alloy", "echo", "fable", "onyx", "nova", "shimmer"},
    }

    if engine not in valid_voices:
        return f"Unsupported TTS engine: {engine}"
    if voice and voice not in valid_voices[engine]:
        return f"Voice '{voice}' is not valid for engine '{engine}'"
    return None


@router.post("/jobs/{job_id}/change-voice", name="Change Voice for Completed Job")
async def change_voice(job_id: str, request: ChangeVoiceRequest):
    """
    Regenerate the audio/video for a completed job with a new voice/engine,
    reusing the translated subtitles to avoid LLM cost.
    """
    from core.database import get_db_connection
    from services.pipeline import ProcessingPipeline
    from utils.cache import TTSCache
    import asyncio

    validation_error = validate_tts_voice(request.tts_engine, request.tts_voice)
    if validation_error:
        return JSONResponse(status_code=400, content={"error": validation_error})
    request.tts_engine = request.tts_engine.strip().lower()
    request.tts_voice = request.tts_voice.strip() if request.tts_voice else None
    
    # 1. Load current metadata
    metadata = job_repository.load_metadata(job_id)
    if not metadata:
        raise JobNotFoundException(job_id)
        
    # 2. Update metadata in SQLite and repo
    metadata.tts_engine = request.tts_engine
    metadata.tts_voice = request.tts_voice
    
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                UPDATE jobs 
                SET status = 'pending', percent = 0, message = 'Bắt đầu chuyển đổi giọng đọc...',
                    tts_engine = ?, tts_voice = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            """, (request.tts_engine, request.tts_voice, job_id))
            conn.commit()
    except Exception as e:
        logger.error(f"Failed to update job for voice change in DB: {e}")
        return JSONResponse(status_code=500, content={"error": "Lỗi cập nhật cơ sở dữ liệu"})
        
    job_repository.save_metadata(job_id, metadata)
    
    # 3. Clean up the target output files in the job directory so we don't return them before they are rewritten
    job_dir = TEMP_DIR / job_id
    audio_mp3 = job_dir / "audio.mp3"
    output_mp4 = job_dir / "output.mp4"
    if audio_mp3.exists():
        audio_mp3.unlink()
    if output_mp4.exists():
        output_mp4.unlink()
        
    # Reset progress in progress manager
    await progress_manager.update(job_id, 0, "Bắt đầu chuyển đổi giọng đọc...", status="pending")
    
    # 4. Start processing pipeline in background
    tts_cache = TTSCache()
    task = asyncio.create_task(
        ProcessingPipeline.process(
            job_id=job_id,
            video_path=metadata.video_path,
            srt_path=metadata.srt_path,
            progress_manager=progress_manager,
            tts_cache=tts_cache,
            audio_only=metadata.audio_only,
            tts_engine=request.tts_engine,
            tts_voice=request.tts_voice,
            allow_tts_fallback=False,
            force_tts_regenerate=True,
            reuse_completed_result=False,
            strict_tts_errors=True,
        )
    )
    progress_manager.register_task(job_id, task)
    
    logger.info(f"Started voice change process for job {job_id} with voice {request.tts_voice}")
    return {"status": "success", "message": "Đã bắt đầu chuyển đổi giọng đọc"}


class TermsDiscoveryRequest(BaseModel):
    video_id_or_url: str = ""
    srt_id_or_url: str
    source_type: str = "link"

@router.post("/discover-terms", name="Discover IT Terms")
async def discover_terms(req: TermsDiscoveryRequest):
    """
    Downloads SRT, parses it, and runs the IT term discovery pipeline
    returning the list of preserved terms and bad translations.
    """
    import tempfile
    import uuid
    import asyncio
    from pathlib import Path
    from services.drive_service import GoogleDriveManager, extract_file_id, download_public_drive_file
    from services.srt_parser import parse_srt
    
    srt_id = extract_file_id(req.srt_id_or_url)
    if not srt_id:
        raise HTTPException(status_code=400, detail="Invalid SRT ID or URL")
        
    temp_dir = Path("temp") / "discover_terms"
    temp_dir.mkdir(parents=True, exist_ok=True)
    temp_file_path = temp_dir / f"{uuid.uuid4()}.srt"
    
    try:
        if req.source_type == "link":
            await download_public_drive_file(srt_id, str(temp_file_path))
        else:
            await asyncio.to_thread(GoogleDriveManager.download_file_by_id, srt_id, str(temp_file_path))
            
        subtitles = parse_srt(str(temp_file_path))
        
        sample_sub_text = " ".join([sub['text'] for sub in subtitles[:20]])
        from services.ai_rewriter import detect_topic
        topic = detect_topic(req.video_id_or_url or "video.mp4", sample_sub_text)
        
        from services.it_term_discovery import detect_terms_local
        local_glossary = detect_terms_local(req.video_id_or_url or "video.mp4", subtitles)
        
        from services.it_term_discovery import _extract_ai_glossary
        ai_payload = await _extract_ai_glossary(req.video_id_or_url or "video.mp4", subtitles, topic, local_glossary["source_hash"])
        
        from services.it_term_discovery import _expand_variants
        preserved_terms = _expand_variants([
            *local_glossary["preserved_terms"],
            *ai_payload.get("preserve_terms", []),
        ])
        
        from services.ai_rewriter import load_it_terms_for_topic, build_preserve_terms
        topic_mapping, topic_preserve = load_it_terms_for_topic(topic)
        topic_mapping.update(local_glossary.get("bad_translation_mapping", {}))
        topic_mapping.update(ai_payload.get("bad_translation_mapping", {}))
        
        all_preserved = build_preserve_terms(topic_mapping, [
            *topic_preserve,
            *preserved_terms,
        ])
        
        return {
            "topic": topic,
            "preserved_terms": all_preserved,
            "bad_translation_mapping": topic_mapping,
        }
    except Exception as e:
        logger.error(f"Failed to discover terms: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if temp_file_path.exists():
            try:
                temp_file_path.unlink()
            except:
                pass
