"""Job repository for persistence with SQLite database"""
from pathlib import Path
from typing import Optional
from models.domain import JobMetadata
from utils.logger import logger
from core.database import get_db_connection


class JobRepository:
    """Repository for job metadata persistence using SQLite database"""

    def __init__(self, temp_dir: Path):
        self.temp_dir = temp_dir
        self.temp_dir.mkdir(exist_ok=True)


    def save_metadata(self, job_id: str, metadata: JobMetadata, status: str = "processing", request_params: Optional[str] = None) -> None:
        """Save job metadata to SQLite database"""
        try:
            with get_db_connection() as conn:
                cursor = conn.cursor()
                # Use INSERT OR REPLACE and COALESCE to preserve status, percent, and message if job exists
                cursor.execute("""
                    INSERT INTO jobs (
                        id, video_path, srt_path, video_filename, srt_filename,
                        audio_only, mode, tts_engine, tts_voice, srt_hash, bg_volume, status, percent, message, request_params, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'Đang khởi tạo...', ?, CURRENT_TIMESTAMP)
                    ON CONFLICT(id) DO UPDATE SET
                        video_path=excluded.video_path,
                        srt_path=excluded.srt_path,
                        video_filename=excluded.video_filename,
                        srt_filename=excluded.srt_filename,
                        audio_only=excluded.audio_only,
                        mode=excluded.mode,
                        tts_engine=excluded.tts_engine,
                        tts_voice=excluded.tts_voice,
                        srt_hash=excluded.srt_hash,
                        bg_volume=excluded.bg_volume,
                        status=excluded.status,
                        request_params=excluded.request_params,
                        updated_at=CURRENT_TIMESTAMP
                """, (
                    metadata.job_id,
                    metadata.video_path,
                    metadata.srt_path,
                    metadata.video_filename,
                    metadata.srt_filename,
                    1 if metadata.audio_only else 0,
                    metadata.mode,
                    metadata.tts_engine,
                    metadata.tts_voice,
                    metadata.srt_hash,
                    metadata.bg_volume,
                    status,
                    request_params
                ))
                conn.commit()
            logger.debug(f"Metadata saved to database for job {job_id}")
        except Exception as e:
            logger.error(f"Failed to save metadata to database for job {job_id}: {e}")
            raise

    def load_metadata(self, job_id: str) -> Optional[JobMetadata]:
        """Load job metadata from SQLite database"""
        try:
            with get_db_connection() as conn:
                cursor = conn.cursor()
                cursor.execute("SELECT * FROM jobs WHERE id = ?", (job_id,))
                row = cursor.fetchone()
                
            if not row:
                return None
                
            # Safely fetch srt_hash from sqlite row dict keys if present
            srt_hash_val = None
            if "srt_hash" in row.keys():
                srt_hash_val = row["srt_hash"]
                
            bg_volume_val = 0.0
            if "bg_volume" in row.keys() and row["bg_volume"] is not None:
                bg_volume_val = float(row["bg_volume"])
                
            return JobMetadata(
                job_id=row["id"],
                video_path=row["video_path"],
                srt_path=row["srt_path"],
                video_filename=row["video_filename"],
                srt_filename=row["srt_filename"],
                audio_only=bool(row["audio_only"]),
                mode=row["mode"],
                tts_engine=row["tts_engine"],
                tts_voice=row["tts_voice"],
                srt_hash=srt_hash_val,
                bg_volume=bg_volume_val
            )
        except Exception as e:
            logger.error(f"Failed to load metadata from database for job {job_id}: {e}")
            return None

    def delete_metadata(self, job_id: str) -> None:
        """Delete job metadata from database"""
        try:
            with get_db_connection() as conn:
                cursor = conn.cursor()
                cursor.execute("DELETE FROM jobs WHERE id = ?", (job_id,))
                conn.commit()
            logger.debug(f"Metadata deleted from database for job {job_id}")
        except Exception as e:
            logger.error(f"Failed to delete metadata from database for job {job_id}: {e}")
            raise

    def get_job_dir(self, job_id: str) -> Path:
        """Get job directory path"""
        return self.temp_dir / job_id
