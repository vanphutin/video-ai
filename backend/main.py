# main.py - OPTIMIZED VERSION

from fastapi import FastAPI, UploadFile, File, BackgroundTasks
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
import os
import uuid
import shutil
import traceback
from pathlib import Path
from dotenv import load_dotenv
import json

load_dotenv()

from services.audio_builder import group_subtitles, build_smooth_audio
from services.srt_parser import parse_srt

# 🔥 IMPORT OPTIMIZED VERSIONS
from services.ai_rewriter_optimized import rewrite_subtitles_optimized
from services.tts_engine_optimized import generate_speech_batch, PersistentTTSCache

from services.video_merger import merge_audio_video
from services.learning_ai import generate_learning_content

from utils.progress import ProgressManager

app = FastAPI(title="Video Dubbing API - Optimized")

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 🔥 Global - Sử dụng Persistent Cache
progress_manager = ProgressManager()
tts_cache = PersistentTTSCache()  # File-based cache thay vì in-memory

# Temp folder
TEMP_DIR = Path("temp")
TEMP_DIR.mkdir(exist_ok=True)


@app.get("/")
async def root():
    return {"message": "Video Dubbing API - Optimized Edition 🚀"}


# -----------------------------
# Upload Video + SRT
# -----------------------------
@app.post("/api/upload")
async def upload_files(
    background_tasks: BackgroundTasks,
    video: UploadFile = File(...),
    srt: UploadFile = File(...)
):
    try:
        job_id = str(uuid.uuid4())
        job_dir = TEMP_DIR / job_id
        job_dir.mkdir(exist_ok=True)

        # Save uploaded files
        video_path = job_dir / video.filename
        srt_path = job_dir / srt.filename

        with open(video_path, "wb") as f:
            shutil.copyfileobj(video.file, f)

        with open(srt_path, "wb") as f:
            shutil.copyfileobj(srt.file, f)

        # Save meta.json
        meta = {
            "job_id": job_id,
            "video_path": str(video_path),
            "srt_path": str(srt_path),
            "video_filename": video.filename,
            "srt_filename": srt.filename,
        }
        meta_path = job_dir / "meta.json"
        with open(meta_path, "w", encoding="utf-8") as f:
            json.dump(meta, f, ensure_ascii=False, indent=2)

        # Background processing
        background_tasks.add_task(
            process_video_optimized,  # 🔥 Sử dụng optimized version
            job_id,
            str(video_path),
            str(srt_path),
            progress_manager
        )

        return {"job_id": job_id, "status": "processing"}

    except Exception as e:
        print(f"[ERROR] Upload failed: {e}")
        traceback.print_exc()
        return JSONResponse({"error": str(e)}, status_code=500)


# -----------------------------
# SSE Progress Endpoint
# -----------------------------
@app.get("/events/{job_id}")
async def sse_progress(job_id: str):
    async def event_stream():
        async for progress in progress_manager.subscribe(job_id):
            yield f"data: {json.dumps(progress)}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


# -----------------------------
# Status & Download
# -----------------------------
@app.get("/api/status/{job_id}")
async def get_status(job_id: str):
    status = progress_manager.get_status(job_id)
    if not status:
        return JSONResponse({"error": "Job not found"}, status_code=404)
    return status


@app.get("/api/download/{job_id}")
async def download_video(job_id: str):
    output_path = TEMP_DIR / job_id / "output.mp4"

    if not output_path.exists():
        return JSONResponse({"error": "File not ready"}, status_code=404)

    return FileResponse(
        output_path,
        media_type="video/mp4",
        filename=f"dubbed_{job_id}.mp4"
    )


# -----------------------------
# Learning API (unchanged)
# -----------------------------
@app.get("/api/learn/{job_id}")
async def learn_from_video(job_id: str):
    try:
        status = progress_manager.get_status(job_id)
        if not status:
            return JSONResponse({"error": "Job not found"}, status_code=404)
        if status.get("status") != "completed":
            return JSONResponse({"error": "Job not completed yet"}, status_code=400)

        data = await generate_learning_content(job_id)
        return data

    except FileNotFoundError as e:
        return JSONResponse({"error": str(e)}, status_code=404)
    except Exception as e:
        print(f"[LEARN API ERROR] {e}")
        traceback.print_exc()
        return JSONResponse({"error": "Internal server error"}, status_code=500)


# -----------------------------
# 🔥 OPTIMIZED Processing Pipeline
# -----------------------------
async def process_video_optimized(job_id: str, video_path: str, srt_path: str, pm: ProgressManager):
    """
    Optimized pipeline:
    - AI Rewriter: 10+ calls → 1-2 calls
    - TTS: 100 sequential → 5 concurrent + cache
    - Learning AI: Cached per job
    """
    try:
        # Step 1: Parse SRT
        await pm.update(job_id, 10, "Đang phân tích phụ đề...")
        subtitles = parse_srt(srt_path)

        # Gộp subtitle
        subtitles = group_subtitles(subtitles, max_words=22)

        # Bổ sung index mới
        for i, sub in enumerate(subtitles, start=1):
            sub["index"] = i

        # Step 2: 🔥 Rewrite với OPTIMIZED VERSION
        await pm.update(job_id, 20, "Đang chuẩn hóa phụ đề bằng AI (optimized)...")
        try:
            rewritten = await rewrite_subtitles_optimized(subtitles, pm, job_id)
            print(f"[PIPELINE] ✅ AI Rewriter completed with {len(rewritten)} subtitles")
        except Exception as e:
            print("[AI REWRITE ERROR] ", e)
            rewritten = subtitles

        # Step 3: 🔥 TTS BATCH PROCESSING
        await pm.update(job_id, 40, "Đang tạo giọng đọc (batch processing)...")
        
        texts = [sub['text'] for sub in rewritten]
        total = len(texts)
        
        print(f"[PIPELINE] Starting batch TTS for {total} texts...")
        
        # Generate all audio in batch (với concurrent processing)
        audio_list = await generate_speech_batch(texts, tts_cache, max_concurrent=5)
        
        # Build segments
        audio_segments = []
        for i, (sub, audio) in enumerate(zip(rewritten, audio_list)):
            audio_segments.append({
                "audio": audio,
                "start_ms": sub["start_ms"],
                "end_ms": sub["end_ms"]
            })
            
            # Update progress
            progress = 40 + int((i + 1) / total * 30)
            if (i + 1) % 5 == 0 or (i + 1) == total:  # Update every 5 items
                await pm.update(job_id, progress, f"TTS: {i+1}/{total}")

        # Step 4: Build final audio
        await pm.update(job_id, 70, "Đang xử lý âm thanh...")
        audio_path = str(Path(video_path).parent / "audio.wav")
        build_smooth_audio(audio_segments, audio_path)

        # Step 5: Merge video
        await pm.update(job_id, 85, "Đang ghép video...")
        output_path = str(Path(video_path).parent / "output.mp4")
        merge_audio_video(video_path, audio_path, output_path)

        # Done
        await pm.update(job_id, 100, "Hoàn thành!", status="completed")
        
        print(f"\n{'='*80}")
        print(f"[PIPELINE] 🎉 Job {job_id} completed successfully!")
        print(f"[PIPELINE] Output: {output_path}")
        print(f"{'='*80}\n")

    except Exception as e:
        print(f"[PIPELINE ERROR] {e}")
        traceback.print_exc()
        await pm.update(job_id, 0, f"Lỗi: {str(e)}", status="error")


# -----------------------------
# 🔥 NEW: Clear cache endpoint
# -----------------------------
@app.post("/api/admin/clear-cache")
async def clear_cache():
    """Clear TTS cache to free disk space"""
    try:
        tts_cache.clear()
        return {"message": "TTS cache cleared successfully"}
    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=500)


@app.get("/api/admin/cache-stats")
async def cache_stats():
    """Get cache statistics"""
    cache_dir = Path("temp/tts_cache")
    if not cache_dir.exists():
        return {"cached_files": 0, "disk_usage_mb": 0}
    
    files = list(cache_dir.glob("*.wav"))
    total_size = sum(f.stat().st_size for f in files)
    
    return {
        "cached_files": len(files),
        "disk_usage_mb": round(total_size / 1024 / 1024, 2)
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)