"""Processing status and download router"""
from pathlib import Path
from fastapi import APIRouter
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
    import shutil
    try:
        # Delete from DB
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("DELETE FROM jobs WHERE id = ?", (job_id,))
            conn.commit()
            
        # Delete temporary folder
        job_dir = TEMP_DIR / job_id
        if job_dir.exists():
            shutil.rmtree(job_dir)
            
        logger.info(f"Deleted job {job_id} and its folder from server")
        return {"status": "success", "message": "Dự án đã được xóa thành công"}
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
            tts_voice=request.tts_voice
        )
    )
    progress_manager.register_task(job_id, task)
    
    logger.info(f"Started voice change process for job {job_id} with voice {request.tts_voice}")
    return {"status": "success", "message": "Đã bắt đầu chuyển đổi giọng đọc"}
