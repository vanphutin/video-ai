# services/learning_ai.py

import os
import json
from pathlib import Path
from typing import Dict, Any, List
import asyncio

from utils.llm_client import get_llm_client_and_model
from services.srt_parser import parse_srt
from services.ai_rewriter import get_all_preserve_terms



# Thư mục temp giống main.py
TEMP_DIR = Path("temp")


def _load_job_meta(job_id: str) -> Dict[str, Any]:
    """Đọc thông tin từ SQLite database qua JobRepository"""
    from repositories.job_repository import JobRepository
    from config.constants import TEMP_DIR
    
    job_repository = JobRepository(TEMP_DIR)
    metadata = job_repository.load_metadata(job_id)
    if not metadata:
        raise FileNotFoundError(f"Job metadata not found in database for job {job_id}")

    return {
        "job_id": metadata.job_id,
        "video_path": metadata.video_path,
        "srt_path": metadata.srt_path,
        "video_filename": metadata.video_filename,
        "srt_filename": metadata.srt_filename,
        "audio_only": metadata.audio_only,
        "mode": metadata.mode,
        "tts_engine": metadata.tts_engine,
        "tts_voice": metadata.tts_voice
    }


def _extract_plain_text_from_srt(srt_path: str) -> str:
    """Đọc SRT và join toàn bộ text thành 1 chuỗi dài"""
    subtitles = parse_srt(srt_path)
    lines = [sub["text"] for sub in subtitles if sub["text"].strip()]
    return "\n".join(lines)


def _pick_candidate_it_terms(text: str, max_terms: int = 30) -> List[str]:
    """
    Lọc ra một số IT terms gợi ý để nhắc AI tập trung.
    """
    lower_text = text.lower()
    candidates = []
    preserve_terms = get_all_preserve_terms()
    for term in preserve_terms:
        if term.lower() in lower_text:
            candidates.append(term)
        if len(candidates) >= max_terms:
            break
    return candidates


async def _call_learning_model(full_text: str) -> Dict[str, Any]:
    """
    Gọi LLM (Azure OpenAI, OpenAI, Groq) để sinh nội dung học tập, có chế độ fallback tự động:
    - summary
    - review_points
    - highlights
    - it_terms
    - interview_questions
    """

    candidate_terms = _pick_candidate_it_terms(full_text)

    prompt = f"""
Bạn là một TRỢ LÝ HỌC TẬP CHUYÊN VỀ LẬP TRÌNH & IT.

NHIỆM VỤ:
Từ nội dung bài giảng dưới đây (là transcript video, có thể tiếng Việt hoặc tiếng Anh, chủ đề IT: Docker, container, server, backend...), hãy tạo ra một BỘ NỘI DUNG HỌC TẬP theo cấu trúc JSON.

YÊU CẦU:
- Chỉ trả về JSON THUẦN (KHÔNG markdown, KHÔNG giải thích thêm bên ngoài).
- Nội dung có thể là TIẾNG VIỆT, nhưng vẫn giữ nguyên các thuật ngữ IT quan trọng (Docker, container, image, server, backend,...).
- Giải thích rõ ràng, dễ hiểu, phù hợp với sinh viên IT.

CẤU TRÚC JSON YÊU CẦU:

{{
  "summary": "Tóm tắt ngắn gọn 5-10 câu về toàn bộ bài giảng (tiếng Việt, giữ nguyên thuật ngữ IT bằng tiếng Anh).",
  "review_points": [
    "Các ý chính cần ôn tập dạng bullet, mỗi phần 1 dòng, tiếng Việt, giữ nguyên thuật ngữ IT.",
    "..."
  ],
  "highlights": [
    "Những ý quan trọng nhất mà người học bắt buộc phải nhớ.",
    "Mỗi highlight nên thật ngắn gọn, súc tích.",
    "..."
  ],
  "it_terms": [
    {{
      "term": "docker container",
      "definition": "Định nghĩa dễ hiểu, tiếng Việt, giữ nguyên thuật ngữ English.",
      "example": "Ví dụ ngắn minh hoạ đúng ngữ cảnh video."
    }},
    {{
      "term": "docker compose",
      "definition": "...",
      "example": "..."
    }}
  ],
  "interview_questions": {{
    "basic": [
      "Câu hỏi phỏng vấn mức cơ bản dựa trên nội dung video.",
      "..."
    ],
    "intermediate": [
      "Câu hỏi phỏng vấn mức trung bình.",
      "..."
    ],
    "advanced": [
      "Câu hỏi phỏng vấn mức nâng cao, mang tính tình huống.",
      "..."
    ]
  }}
}}

LƯU Ý:
- "it_terms": ưu tiên các thuật ngữ xuất hiện trong nội dung, đặc biệt là các thuật ngữ: {", ".join(candidate_terms) if candidate_terms else "docker, container, image, registry, server, backend, deployment, environment, pipeline"}.
- Câu hỏi phỏng vấn phải bám sát NỘI DUNG BÀI GIẢNG, không nói chung chung.

ĐÂY LÀ NỘI DUNG BÀI GIẢNG (TRANSCRIPT):

\"\"\" 
{full_text}
\"\"\"

Hãy TRẢ VỀ DUY NHẤT một JSON hợp lệ theo đúng cấu trúc trên.
"""

    exclude_providers = []
    max_retries = 3
    raw = None

    for attempt in range(max_retries):
        try:
            client, model, provider = get_llm_client_and_model(exclude_providers)
            print(f"[LEARN AI] Calling {provider.upper()} ({model}) to generate learning content (attempt {attempt+1}/{max_retries})...")
            
            def _call():
                resp = client.chat.completions.create(
                    model=model,
                    messages=[{"role": "user", "content": prompt}],
                    temperature=0.2,
                    max_tokens=3000,
                )
                return resp.choices[0].message.content

            raw = await asyncio.to_thread(_call)
            print(f"[LEARN AI] SUCCESS: {provider.upper()} response received, length: {len(raw)}")
            break
        except Exception as e:
            print(f"[LEARN AI] ERROR: {provider.upper()} API error: {e}")
            error_msg = str(e).lower()
            if "deploymentnotfound" in error_msg or "not found" in error_msg or "404" in error_msg or "unauthorized" in error_msg or "401" in error_msg:
                print(f"[LEARN AI] WARNING: Permanent error with {provider.upper()}. Excluding this provider from future attempts.")
                if provider not in exclude_providers:
                    exclude_providers.append(provider)
            
            if attempt == max_retries - 1:
                # Return empty template if all else fails
                print("[LEARN AI] WARNING: All LLM providers failed to generate learning content - using empty template")
                return {
                    "summary": "Không thể sinh nội dung học tập do lỗi kết nối AI.",
                    "review_points": [],
                    "highlights": [],
                    "it_terms": [],
                    "interview_questions": {
                        "basic": [],
                        "intermediate": [],
                        "advanced": [],
                    },
                }
            await asyncio.sleep(1)

    # Thử parse JSON
    import re

    # Tìm đoạn JSON { ... }
    match = re.search(r"\{[\s\S]*\}", raw)
    if not match:
        print("[LEARN AI] ERROR: Response does not contain JSON")
        return {
            "summary": "Không thể phân tích dữ liệu AI.",
            "review_points": [],
            "highlights": [],
            "it_terms": [],
            "interview_questions": {
                "basic": [],
                "intermediate": [],
                "advanced": [],
            },
        }

    json_str = match.group(0)

    try:
        data = json.loads(json_str)
    except Exception as e:
        print("[LEARN AI] ERROR: JSON parse error:", e)
        data = {
            "summary": "Lỗi phân tích cú pháp bài học từ AI.",
            "review_points": [],
            "highlights": [],
            "it_terms": [],
            "interview_questions": {
                "basic": [],
                "intermediate": [],
                "advanced": [],
            },
        }

    return data


async def generate_learning_content(job_id: str) -> Dict[str, Any]:
    """
    Hàm chính: đọc SRT theo job_id, gọi AI, cache kết quả vào file JSON.
    """

    job_dir = TEMP_DIR / job_id
    job_dir.mkdir(exist_ok=True)

    # Nếu đã có file learn.json thì đọc ra luôn (cache)
    learn_path = job_dir / "learn.json"
    if learn_path.exists():
        print(f"[LEARN AI] CACHE: Using cached learning content for job {job_id}")
        with open(learn_path, "r", encoding="utf-8") as f:
            return json.load(f)

    # Đọc meta để biết srt_path
    meta = _load_job_meta(job_id)
    srt_path = meta.get("srt_path")
    if not srt_path or not Path(srt_path).exists():
        raise FileNotFoundError(f"SRT file not found for job {job_id}")

    # Lấy toàn bộ text từ SRT
    full_text = _extract_plain_text_from_srt(srt_path)

    # Gọi AI sinh nội dung
    learning_data = await _call_learning_model(full_text)

    # Lưu cache
    with open(learn_path, "w", encoding="utf-8") as f:
        json.dump(learning_data, f, ensure_ascii=False, indent=2)

    print(f"[LEARN AI] SUCCESS: Learning content saved to {learn_path}")

    return learning_data
