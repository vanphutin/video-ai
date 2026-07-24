"""YouTube job submission endpoints."""

import json
import uuid
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from config.constants import TEMP_DIR
from models.domain import JobMetadata
from models.responses import ProcessResponse
from repositories.job_repository import JobRepository
from services.youtube_downloader import validate_youtube_url
from utils.progress import progress_manager


router = APIRouter(prefix="/api/youtube", tags=["youtube"])
job_repository = JobRepository(TEMP_DIR)


class YouTubeProcessRequest(BaseModel):
    url: str = Field(..., min_length=10, max_length=2048)
    audio_only: bool = True
    online_mode: bool = True
    tts_engine: str = "edge"
    tts_voice: Optional[str] = None
    bg_volume: float = Field(default=0.0, ge=0.0, le=1.0)


@router.post("/process", response_model=ProcessResponse)
async def process_youtube(request: YouTubeProcessRequest):
    try:
        url = validate_youtube_url(request.url)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    job_id = str(uuid.uuid4())
    job_dir = TEMP_DIR / job_id
    metadata = JobMetadata(
        job_id=job_id,
        video_path=None,
        srt_path=str(job_dir / "subtitle.srt"),
        video_filename="YouTube video",
        srt_filename="YouTube subtitles",
        audio_only=True if request.online_mode else request.audio_only,
        mode="youtube",
        tts_engine=request.tts_engine,
        tts_voice=request.tts_voice,
        bg_volume=request.bg_volume,
    )
    job_repository.save_metadata(
        job_id,
        metadata,
        status="pending",
        request_params=json.dumps({"url": url, "online_mode": request.online_mode}),
    )
    await progress_manager.update(job_id, 0, "Đang chờ tải video YouTube...", status="pending")
    return ProcessResponse(job_id=job_id, status="pending")
