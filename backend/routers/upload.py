"""Upload router"""
import uuid
import shutil
import traceback
from pathlib import Path
from typing import Optional

import asyncio
from fastapi import APIRouter, UploadFile, File, Form
from fastapi.responses import JSONResponse

from config.settings import settings
from config.constants import TEMP_DIR
from models.domain import JobMetadata
from models.responses import ProcessResponse
from repositories.job_repository import JobRepository
from services.pipeline import ProcessingPipeline
from utils.progress import progress_manager
from utils.cache import TTSCache
from utils.logger import logger

router = APIRouter(prefix="/api", tags=["upload"])
tts_cache = TTSCache()
job_repository = JobRepository(TEMP_DIR)


@router.post("/upload", response_model=ProcessResponse, name="Upload Files")
async def upload_files(
    video: Optional[UploadFile] = File(None),
    srt: UploadFile = File(...),
    audio_only: bool = Form(False),
    tts_engine: str = Form("edge"),
    tts_voice: Optional[str] = Form(None)
):
    """
    Upload video and SRT files for processing.
    
    - **video**: Video file (optional in audio_only mode)
    - **srt**: SRT subtitle file (required)
    - **audio_only**: If True, only generate audio without merging video
    """
    try:
        job_id = str(uuid.uuid4())
        job_dir = TEMP_DIR / job_id
        job_dir.mkdir(exist_ok=True)

        logger.info(f"Starting new job: {job_id}")

        # Save uploaded files
        video_path = None
        video_filename = None
        
        if video and video.filename:
            video_path = job_dir / video.filename
            video_filename = video.filename
            with open(video_path, "wb") as f:
                shutil.copyfileobj(video.file, f)
            logger.debug(f"Video saved: {video_path}")

        srt_path = job_dir / srt.filename
        with open(srt_path, "wb") as f:
            shutil.copyfileobj(srt.file, f)
        logger.debug(f"SRT saved: {srt_path}")
        # Calculate srt_hash
        import hashlib
        with open(srt_path, "rb") as f:
            srt_content = f.read()
        srt_hash = hashlib.md5(srt_content).hexdigest()

        # Create and save metadata
        metadata = JobMetadata(
            job_id=job_id,
            video_path=str(video_path) if video_path else None,
            srt_path=str(srt_path),
            video_filename=video_filename,
            srt_filename=srt.filename,
            audio_only=audio_only,
            mode="upload",
            tts_engine=tts_engine,
            tts_voice=tts_voice,
            srt_hash=srt_hash
        )
        job_repository.save_metadata(job_id, metadata)
        # Set job status to processing immediately to avoid JobNotFoundException on early cancel
        await progress_manager.update(job_id, 0, "Đang khởi tạo...", status="processing")

        # Start asynchronous task and register it for cancellation support
        task = asyncio.create_task(
            ProcessingPipeline.process(
                job_id=job_id,
                video_path=str(video_path) if video_path else None,
                srt_path=str(srt_path),
                progress_manager=progress_manager,
                tts_cache=tts_cache,
                audio_only=audio_only,
                tts_engine=tts_engine,
                tts_voice=tts_voice
            )
        )

        progress_manager.register_task(job_id, task)

        logger.info(f"Job {job_id} queued for processing")
        return ProcessResponse(job_id=job_id, status="processing")

    except Exception as e:
        logger.error(f"Upload failed: {e}", exc_info=True)
        return JSONResponse({"error": str(e)}, status_code=500)
