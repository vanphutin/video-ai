"""Application settings and configuration"""
import os
from pathlib import Path
from typing import Optional
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent

load_dotenv(PROJECT_DIR / ".env")
load_dotenv(BACKEND_DIR / ".env", override=True)


class Settings:
    """Central configuration management"""

    # FastAPI
    APP_TITLE: str = "Video Dubbing API"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = os.getenv("DEBUG", "False").lower() == "true"

    # CORS
    CORS_ORIGINS: list = ["*"]
    CORS_CREDENTIALS: bool = True
    CORS_METHODS: list = ["*"]
    CORS_HEADERS: list = ["*"]

    # Server
    HOST: str = "0.0.0.0"
    PORT: int = 8000

    # APIs & Keys
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "").strip()
    OPENAI_ADMIN_KEY: str = os.getenv("OPENAI_ADMIN_KEY", "").strip()
    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "").strip()
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()

    # Google Drive
    GOOGLE_CREDENTIALS_FILE: Path = Path("credentials.json")
    GOOGLE_TOKEN_FILE: Path = Path("token.json")
    DRIVE_AUTH_REDIRECT_URI: str = "http://localhost:8000/api/drive/callback"

    # Paths
    TEMP_DIR: Path = Path("temp")

    @classmethod
    def get_openai_key(cls) -> str:
        """Get OpenAI API key, raise error if not set"""
        if not cls.OPENAI_API_KEY:
            raise ValueError("OPENAI_API_KEY is not configured")
        return cls.OPENAI_API_KEY

    @classmethod
    def get_groq_key(cls) -> str:
        """Get Groq API key, raise error if not set"""
        if not cls.GROQ_API_KEY:
            raise ValueError("GROQ_API_KEY is not configured")
        return cls.GROQ_API_KEY

    @classmethod
    def get_gemini_key(cls) -> str:
        """Get Gemini API key, raise error if not set"""
        if not cls.GEMINI_API_KEY:
            raise ValueError("GEMINI_API_KEY is not configured")
        return cls.GEMINI_API_KEY


# Instance toàn cục
settings = Settings()
