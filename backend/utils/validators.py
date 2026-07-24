"""Validation utilities"""
import os
from pathlib import Path
from config.constants import SUPPORTED_VIDEO_FORMATS, SUPPORTED_AUDIO_FORMATS, SRT_FORMAT


def validate_video_file(file_path: str) -> bool:
    """Check if file is a valid video format"""
    path = Path(file_path)
    return path.suffix.lower() in SUPPORTED_VIDEO_FORMATS


def validate_audio_file(file_path: str) -> bool:
    """Check if file is a valid audio format"""
    path = Path(file_path)
    return path.suffix.lower() in SUPPORTED_AUDIO_FORMATS


def validate_srt_file(file_path: str) -> bool:
    """Check if file is a valid SRT format"""
    path = Path(file_path)
    return path.suffix.lower() == SRT_FORMAT


def file_exists(file_path: str) -> bool:
    """Check if file exists"""
    return Path(file_path).exists()


def is_vietnamese_srt(file_path: str) -> bool:
    """Detect if SRT file is Vietnamese based on filename"""
    path = Path(file_path)
    if path.suffix.lower() != SRT_FORMAT:
        return False

    # Match language markers only at the end of the stem. A substring check
    # incorrectly classified names such as ``youtube_video.en.srt`` as
    # Vietnamese because ``video`` begins with ``vi``.
    base_name = path.stem.lower()
    return base_name in {"vi", "vn"} or base_name.endswith(("_vi", "_vn", ".vi", ".vn"))
