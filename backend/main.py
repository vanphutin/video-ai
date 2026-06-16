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
from routers import health, upload, processing, drive, learning, token_manager
from config.settings import settings
from config.constants import TEMP_DIR
from utils.logger import logger
from utils.cost_tracker import init_custom_keys

# Initialize custom API keys
init_custom_keys()

from contextlib import asynccontextmanager
from fastapi import FastAPI

@asynccontextmanager
async def lifespan(app: FastAPI):
    from core.database import init_db, get_db_connection
    init_db()
    
    # Recover any jobs that are stuck in 'processing' or 'pending' state
    # and update them to 'error' with message 'Hệ thống khởi động lại'
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                UPDATE jobs 
                SET status = 'error', message = 'Hệ thống khởi động lại do sự cố hoặc cập nhật' 
                WHERE status IN ('processing', 'pending')
            """)
            conn.commit()
            logger.info("Dangling/stuck jobs have been recovered/marked as failed on startup.")
    except Exception as e:
        logger.error(f"Failed to recover dangling jobs on startup: {e}")
    yield

# Create FastAPI app
app = create_app(lifespan=lifespan)

# Register routers
app.include_router(health.router)
app.include_router(upload.router)
app.include_router(processing.router)
app.include_router(drive.router)
app.include_router(learning.router)
app.include_router(token_manager.router)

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
