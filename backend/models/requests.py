"""Request models (Pydantic schemas)"""
from pydantic import BaseModel, Field
from typing import Optional
from config.enums import FileSourceType, ProcessingMode


class DriveProcessRequest(BaseModel):
    """Request để xử lý file từ Google Drive"""
    video_id_or_url: Optional[str] = Field("", description="Video file ID hoặc URL")
    srt_id_or_url: str = Field(..., description="SRT file ID hoặc URL")
    source_type: FileSourceType = Field(default=FileSourceType.LINK, description="Link hoặc Explorer")
    audio_only: bool = Field(default=False, description="Chỉ tạo audio (không merge video)")
    tts_engine: Optional[str] = Field(default="edge", description="Bộ chuyển đổi giọng nói (edge, openai hoặc azure)")
    tts_voice: Optional[str] = Field(default=None, description="Giọng đọc của TTS")
    bg_volume: Optional[float] = Field(default=0.0, description="Âm lượng nhạc nền/âm thanh gốc (0.0 đến 1.0)")
    custom_preserved_terms: Optional[list[str]] = Field(default=None, description="Custom terms to preserve during translation")



class UploadRequest(BaseModel):
    """Request để upload file cục bộ"""
    audio_only: bool = Field(default=False, description="Chỉ tạo audio")


class JobQuery(BaseModel):
    """Query parameters cho job"""
    job_id: str = Field(..., description="Job ID")
