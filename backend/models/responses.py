"""Response models (Pydantic schemas)"""
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from config.enums import JobStatus


class ProgressUpdate(BaseModel):
    """Progress update message"""
    progress: int = Field(..., description="Progress percentage 0-100")
    message: str = Field(..., description="Progress message")
    status: JobStatus = Field(default=JobStatus.PROCESSING, description="Job status")


class JobResponse(BaseModel):
    """Job response"""
    job_id: str
    status: JobStatus
    progress: int
    message: str
    audio_only: Optional[bool] = None


class ProcessResponse(BaseModel):
    """Processing start response"""
    job_id: str
    status: str


class DriveStatusResponse(BaseModel):
    """Google Drive connection status"""
    has_credentials: bool
    authenticated: bool


class DriveFileInfo(BaseModel):
    """Information about a file in Google Drive"""
    id: str
    name: str
    mimeType: str
    modifiedTime: Optional[str] = None
    videoMediaMetadata: Optional[Dict[str, Any]] = None
    shortcutDetails: Optional[Dict[str, Any]] = None


class DriveListResponse(BaseModel):
    """List of files from Google Drive"""
    files: List[DriveFileInfo]


class LearningContent(BaseModel):
    """Learning content generated from video"""
    summary: str
    review_points: List[str]
    highlights: List[str]
    it_terms: List[Dict[str, str]]
    interview_questions: Dict[str, List[str]]


class ErrorResponse(BaseModel):
    """Error response"""
    error: str


# ── Course Study Playlist ──────────────────────────────────────────────────

class LessonInfo(BaseModel):
    """A single lesson (video + optional SRT) inside a chapter"""
    video_id: str
    video_name: str
    srt_id: Optional[str] = None
    srt_name: Optional[str] = None
    duration_ms: Optional[int] = None


class ChapterInfo(BaseModel):
    """A chapter (subfolder) inside the parent course folder"""
    chapter_id: str
    chapter_name: str
    lesson_count: int
    lessons: List[LessonInfo]
    lessons_loaded: bool = True


class ScanCourseResponse(BaseModel):
    """Paginated response for GET /api/drive/scan-course"""
    chapters: List[ChapterInfo]
    total_chapters: int
    has_more: bool
    next_offset: int
