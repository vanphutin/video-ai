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
    from config.constants import VIETNAMESE_SRT_SUFFIXES
    file_name = Path(file_path).name.lower()
    base_name = Path(file_path).stem.lower()
    return any(suffix in file_name for suffix in VIETNAMESE_SRT_SUFFIXES) or base_name in ('vi', 'vn')
