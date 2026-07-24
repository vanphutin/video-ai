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
from routers import health, upload, processing, drive, learning, token_manager, youtube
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
    
    import asyncio
    # Recover any jobs that are stuck in 'processing' state
    # and reset them to 'pending' so they get automatically re-processed
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                UPDATE jobs 
                SET status = 'pending', message = 'Đang chờ xử lý lại sau khi hệ thống khởi động...', percent = 0 
                WHERE status = 'processing'
            """)
            conn.commit()
            logger.info("Dangling/processing jobs have been reset to pending state on startup.")
    except Exception as e:
        logger.error(f"Failed to recover dangling jobs on startup: {e}")

    # Start background scheduler
    from services.queue_scheduler import start_queue_scheduler
    from services.cleanup_daemon import start_cleanup_daemon
    
    scheduler_task = asyncio.create_task(start_queue_scheduler())
    cleanup_task = asyncio.create_task(start_cleanup_daemon())
    
    yield
    
    # Shutdown background tasks
    scheduler_task.cancel()
    cleanup_task.cancel()
    try:
        await asyncio.gather(scheduler_task, cleanup_task, return_exceptions=True)
    except Exception as gather_err:
        logger.warning(f"Error gathering background tasks on shutdown: {gather_err}")

# Create FastAPI app
app = create_app(lifespan=lifespan)

# Register routers
app.include_router(health.router)
app.include_router(upload.router)
app.include_router(processing.router)
app.include_router(drive.router)
app.include_router(learning.router)
app.include_router(token_manager.router)
app.include_router(youtube.router)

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
