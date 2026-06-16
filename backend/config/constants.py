"""Application constants"""
import os
from pathlib import Path

# Thư mục
TEMP_DIR = Path("temp")
TEMP_DIR.mkdir(exist_ok=True)

# Xử lý
MAX_PARALLEL_TTS_REQUESTS = 5
MAX_SUBTITLE_WORDS_PER_GROUP = 50

# File extensions
SUPPORTED_VIDEO_FORMATS = (".mp4", ".mkv", ".mov", ".avi", ".flv", ".wmv")
SUPPORTED_AUDIO_FORMATS = (".mp3", ".wav", ".aac", ".m4a")
SRT_FORMAT = ".srt"

# Language detection
VIETNAMESE_CHARS = "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ"
LANGUAGE_DETECTION_THRESHOLD = 0.1  # 10%

# Vietnamese SRT indicators
VIETNAMESE_SRT_SUFFIXES = ("_vi", "_vn", ".vi.srt", ".vn.srt")

# Progress steps (%)
PROGRESS_PARSE_SRT = 10
PROGRESS_REWRITE_AI = 20
PROGRESS_TTS_START = 40
PROGRESS_TTS_END = 70
PROGRESS_BUILD_AUDIO = 85
PROGRESS_MERGE_VIDEO = 95
PROGRESS_COMPLETE = 100

# Messages
MSG_PARSE_SRT = "Đang phân tích phụ đề..."
MSG_REWRITE_AI = "Đang chuẩn hóa phụ đề bằng AI..."
MSG_VIETNAMESE_DETECTED = "Phát hiện phụ đề tiếng Việt. Bỏ qua dịch thuật AI..."
MSG_TTS_GENERATING = "Đang tạo giọng đọc..."
MSG_TTS_PROGRESS = "TTS song song: {}/{}"
MSG_BUILD_AUDIO = "Đang xử lý âm thanh..."
MSG_MERGE_VIDEO = "Đang ghép video..."
MSG_COMPLETED = "Hoàn thành!"
MSG_INITIALIZING = "Khởi tạo job từ Google Drive..."
MSG_CONNECTING_DRIVE = "Đang kết nối tới Google Drive..."
MSG_SCANNING_FOLDER = "Đang quét thư mục Google Drive để tìm file..."
MSG_DOWNLOADING_VIDEO = "Đang tải video từ Google Drive..."
MSG_DOWNLOADING_SRT = "Đang tải phụ đề từ Google Drive..."

# Cache
CACHE_ENABLED = True
CACHE_TTL_HOURS = 24
