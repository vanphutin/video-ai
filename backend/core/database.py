"""Database configuration and connection context managers"""
import sqlite3
from pathlib import Path
from contextlib import contextmanager
from utils.logger import logger

DB_FILE = Path(__file__).resolve().parents[1] / "data" / "database.db"

def init_db():
    """Initialize database and create tables if they do not exist"""
    DB_FILE.parent.mkdir(exist_ok=True)
    logger.info(f"Initializing SQLite database at {DB_FILE}")
    with get_db_connection() as conn:
        cursor = conn.cursor()
        
        # Create jobs table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS jobs (
                id TEXT PRIMARY KEY,
                status TEXT NOT NULL DEFAULT 'processing',
                percent INTEGER NOT NULL DEFAULT 0,
                message TEXT DEFAULT '',
                srt_hash TEXT,
                video_path TEXT,
                srt_path TEXT,
                video_filename TEXT,
                srt_filename TEXT,
                audio_only INTEGER NOT NULL DEFAULT 0,
                mode TEXT DEFAULT 'unknown',
                tts_engine TEXT DEFAULT 'edge',
                tts_voice TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        
        # Create payments table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS payments (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                amount REAL NOT NULL,
                status TEXT NOT NULL,
                idempotency_key TEXT UNIQUE NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        
        # Create key_value_store table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS key_value_store (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        
        # Create translation_cache table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS translation_cache (
                src_hash TEXT NOT NULL,
                lang_pair TEXT NOT NULL,
                src_text TEXT NOT NULL,
                translated_text TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (src_hash, lang_pair)
            )
        """)
        
        conn.commit()
        logger.info("Database initialized successfully.")

@contextmanager
def get_db_connection():
    """Get a thread-safe connection to the SQLite database with transaction safety"""
    conn = sqlite3.connect(DB_FILE, timeout=30.0)
    # Enable dict factory to easily read rows as dictionary key-value pairs
    conn.row_factory = sqlite3.Row
    # Enable foreign keys support
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
    except Exception as e:
        conn.rollback()
        logger.error(f"Database transaction error, rolled back: {e}")
        raise
    finally:
        conn.close()
