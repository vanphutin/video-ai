"""Domain models (business logic data structures)"""
from dataclasses import dataclass
from typing import List, Optional, Dict
from config.enums import Language


@dataclass
class Subtitle:
    """Subtitle data structure"""
    index: int
    text: str
    start_ms: int
    end_ms: int


@dataclass
class AudioSegment:
    """Audio segment data"""
    audio: bytes  # Audio data
    start_ms: int
    end_ms: int


@dataclass
class JobMetadata:
    """Job metadata"""
    job_id: str
    video_path: Optional[str]
    srt_path: str
    video_filename: Optional[str]
    srt_filename: str
    audio_only: bool
    mode: str = "unknown"
    tts_engine: str = "edge"
    tts_voice: Optional[str] = None
    srt_hash: Optional[str] = None
    bg_volume: float = 0.0

    def to_dict(self) -> dict:
        """Convert to dictionary for JSON serialization"""
        return {
            "job_id": self.job_id,
            "video_path": self.video_path,
            "srt_path": self.srt_path,
            "video_filename": self.video_filename,
            "srt_filename": self.srt_filename,
            "audio_only": self.audio_only,
            "mode": self.mode,
            "tts_engine": self.tts_engine,
            "tts_voice": self.tts_voice,
            "srt_hash": self.srt_hash,
            "bg_volume": self.bg_volume,
        }

    @classmethod
    def from_dict(cls, data: dict) -> "JobMetadata":
        """Create from dictionary"""
        return cls(
            job_id=data.get("job_id", ""),
            video_path=data.get("video_path"),
            srt_path=data.get("srt_path", ""),
            video_filename=data.get("video_filename"),
            srt_filename=data.get("srt_filename", ""),
            audio_only=data.get("audio_only", False),
            mode=data.get("mode", "unknown"),
            tts_engine=data.get("tts_engine", "edge"),
            tts_voice=data.get("tts_voice"),
            srt_hash=data.get("srt_hash"),
            bg_volume=float(data.get("bg_volume", 0.0)),
        )


