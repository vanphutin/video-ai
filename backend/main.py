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

from services.audio_builder import group_subtitles
from services.srt_parser import parse_srt
from services.ai_rewriter import rewrite_subtitles
from services.tts_engine import generate_speech
from services.audio_builder import build_smooth_audio, group_subtitles
from services.video_merger import merge_audio_video
from services.learning_ai import generate_learning_content  # 🔥 NEW

from utils.progress import ProgressManager
from utils.cache import TTSCache

app = FastAPI(title="Video Dubbing API")

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global
progress_manager = ProgressManager()
tts_cache = TTSCache()

# Temp folder
TEMP_DIR = Path("temp")
TEMP_DIR.mkdir(exist_ok=True)


@app.get("/")
async def root():
    return {"message": "Video Dubbing API - Ready"}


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

        # 🔥 SAVE META.JSON cho job này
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
            process_video,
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
# NEW: Learning API
# -----------------------------
@app.get("/api/learn/{job_id}")
async def learn_from_video(job_id: str):
    """
    API chính cho FE:
    - FE gọi sau khi video đã 'completed'
    - Trả về:
      {
        summary: string,
        review_points: string[],
        highlights: string[],
        it_terms: [{ term, definition, example }],
        interview_questions: {
          basic: string[],
          intermediate: string[],
          advanced: string[]
        }
      }
    """
    try:
        # (Optional) kiểm tra job đã completed chưa
        status = progress_manager.get_status(job_id)
        if not status:
            return JSONResponse({"error": "Job not found"}, status_code=404)
        if status.get("status") != "completed":
            # Tuỳ bạn, có thể cho phép học từ SRT dù chưa merge xong
            # Ở đây mình cứng: bắt buộc completed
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
# Processing Pipeline
# -----------------------------
async def process_video(job_id: str, video_path: str, srt_path: str, pm: ProgressManager):
    try:
        # Step 1: Parse SRT
        await pm.update(job_id, 10, "Đang phân tích phụ đề...")
        subtitles = parse_srt(srt_path)

        # Gộp subtitle
        subtitles = group_subtitles(subtitles, max_words=22)

        # Bổ sung index mới
        for i, sub in enumerate(subtitles, start=1):
            sub["index"] = i

        # Step 2: Rewrite
        await pm.update(job_id, 20, "Đang chuẩn hóa phụ đề bằng AI...")
        try:
            rewritten = await rewrite_subtitles(subtitles, pm, job_id)
        except Exception as e:
            print("[AI REWRITE ERROR] ", e)
            rewritten = subtitles

        # Step 3: TTS
        await pm.update(job_id, 40, "Đang tạo giọng đọc...")
        audio_segments = []
        total = len(rewritten)

        for i, sub in enumerate(rewritten):
            audio = await generate_speech(sub['text'], tts_cache)
            audio_segments.append({
                "audio": audio,
                "start_ms": sub["start_ms"],
                "end_ms": sub["end_ms"]
            })
            progress = 40 + int((i + 1) / total * 30)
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

    except Exception as e:
        await pm.update(job_id, 0, f"Lỗi: {str(e)}", status="error")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
