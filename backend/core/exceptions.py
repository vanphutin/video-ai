"""Custom exceptions"""


class AppException(Exception):
    """Base application exception"""
    def __init__(self, message: str, status_code: int = 500):
        self.message = message
        self.status_code = status_code
        super().__init__(message)


class JobNotFoundException(AppException):
    """Job not found"""
    def __init__(self, job_id: str):
        super().__init__(f"Job {job_id} not found", status_code=404)


class JobNotCompletedException(AppException):
    """Job not yet completed"""
    def __init__(self, job_id: str):
        super().__init__(f"Job {job_id} not completed yet", status_code=400)


class FileNotReadyException(AppException):
    """File not ready for download"""
    def __init__(self, file_type: str):
        super().__init__(f"{file_type} file not ready", status_code=404)


class GoogleDriveException(AppException):
    """Google Drive operations error"""
    def __init__(self, message: str):
        super().__init__(f"Google Drive error: {message}", status_code=500)


class InvalidFileException(AppException):
    """Invalid file"""
    def __init__(self, message: str):
        super().__init__(f"Invalid file: {message}", status_code=400)


class TtsException(AppException):
    """Text-to-speech generation error"""
    def __init__(self, message: str):
        super().__init__(f"TTS error: {message}", status_code=500)


class AIRewriteException(AppException):
    """AI rewriting error"""
    def __init__(self, message: str):
        super().__init__(f"AI rewrite error: {message}", status_code=500)
