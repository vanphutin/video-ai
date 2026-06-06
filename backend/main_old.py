"""
Video Dubbing API - Main Entry Point

Cấu trúc được thiết kế để dễ mở rộng:
- config/: Centralized configuration & constants
- core/: Application initialization & exception handling
- models/: Pydantic schemas & domain models
- services/: Business logic (srt_parser, ai_rewriter, tts_engine, etc.)
- repositories/: Data persistence layer
- routers/: API endpoints (upload, processing, drive, learning)
- utils/: Utilities (cache, progress, logging, validators)
"""

import uvicorn
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from core.app import create_app
from routers import health, upload, processing, drive, learning
from config.settings import settings
from config.constants import TEMP_DIR
from utils.logger import logger

# Create FastAPI app
app = create_app()

# Register routers
app.include_router(health.router)
app.include_router(upload.router)
app.include_router(processing.router)
app.include_router(drive.router)
app.include_router(learning.router)

# Global exception handler for validation errors
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc):
    return JSONResponse(
        status_code=422,
        content={"error": "Validation error", "details": str(exc)}
    )


if __name__ == "__main__":
    logger.info("=" * 60)
    logger.info("Starting Video Dubbing API Server")
    logger.info(f"Debug mode: {settings.DEBUG}")
    logger.info(f"Temp directory: {TEMP_DIR}")
    logger.info("=" * 60)
    
    uvicorn.run(
        app,
        host=settings.HOST,
        port=settings.PORT,
        log_level="info" if not settings.DEBUG else "debug"
    )
