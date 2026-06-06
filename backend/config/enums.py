"""Enums for the application"""
from enum import Enum


class JobStatus(str, Enum):
    """Status của một job"""
    PROCESSING = "processing"
    COMPLETED = "completed"
    ERROR = "error"
    PENDING = "pending"
    CANCELLED = "cancelled"


class FileSourceType(str, Enum):
    """Source type khi tải file"""
    LINK = "link"  # Public link
    EXPLORER = "explorer"  # Via Google Drive Explorer


class ProcessingMode(str, Enum):
    """Mode xử lý video"""
    VIDEO_WITH_AUDIO = "video_with_audio"  # Full video dubbing
    AUDIO_ONLY = "audio_only"  # Audio only (text to speech)


class Language(str, Enum):
    """Ngôn ngữ hỗ trợ"""
    VIETNAMESE = "vi"
    ENGLISH = "en"
