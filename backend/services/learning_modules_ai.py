# services/learning_modules_ai.py

import os
import json
import re
import asyncio
import hashlib
from pathlib import Path
from typing import Dict, Any, List, Optional

from utils.llm_client import get_llm_client_and_model
from services.learning_ai import _extract_plain_text_from_srt, _load_job_meta, TEMP_DIR


# ─── Difficulty Configuration ──────────────────────────────────────────────────

DIFFICULTY_CONFIG = {
    "basic": {
        "label": "Cơ bản",
        "quiz_desc": "Câu hỏi nhận biết, ghi nhớ. Đáp án rõ ràng, không đánh lừa.",
        "practice_desc": "Bài tập gõ 1 lệnh đơn giản, không cần kết hợp nhiều bước.",
        "num_questions_multiplier": 1.0,
    },
    "medium": {
        "label": "Trung bình",
        "quiz_desc": "Câu hỏi yêu cầu hiểu bản chất, áp dụng kiến thức. Các phương án gần nhau hơn.",
        "practice_desc": "Bài tập kết hợp 2-3 lệnh hoặc pipeline, cần hiểu context.",
        "num_questions_multiplier": 1.0,
    },
    "advanced": {
        "label": "Nâng cao",
        "quiz_desc": "Câu hỏi phân tích, đánh giá, so sánh giải pháp. Tình huống phức tạp, đáp án rất gần nhau.",
        "practice_desc": "Bài tập viết script/config phức tạp, xử lý edge case, tối ưu hiệu suất.",
        "num_questions_multiplier": 1.0,
    },
}

LAB_PROMPT_VERSION = "scenario_lab_v2_lesson_grounded"
OFF_TOPIC_TECH_KEYWORDS = {
    "docker": ["docker", "container", "dockerfile", "compose"],
    "kubernetes": ["kubernetes", "kubectl", "pod", "helm", "eks"],
    "terraform": ["terraform", "provider", "tfstate", "hcl"],
    "aws": ["aws", "ec2", "s3", "iam", "vpc"],
    "nestjs": ["nest", "nestjs", "controller", "provider", "module", "decorator"],
}


def build_lab_cache_key(job_ids: List[str]) -> str:
    """Build a cache key that changes when prompt/version/source SRT changes."""
    parts = [LAB_PROMPT_VERSION, *sorted(job_ids)]
    for job_id in sorted(job_ids):
        try:
            meta = _load_job_meta(job_id)
            srt_path = meta.get("srt_path")
            parts.append(str(meta.get("video_filename") or ""))
            parts.append(str(meta.get("srt_filename") or ""))
            if srt_path and Path(srt_path).exists():
                digest = hashlib.md5(Path(srt_path).read_bytes()).hexdigest()
                parts.append(digest)
        except Exception:
            parts.append(f"{job_id}:missing-meta")
    return hashlib.md5("|".join(parts).encode("utf-8")).hexdigest()


def _detect_lesson_topic(text: str, title: str = "") -> str:
    combined = f"{title}\n{text}".lower()
    scores = {
        topic: sum(1 for keyword in keywords if keyword in combined)
        for topic, keywords in OFF_TOPIC_TECH_KEYWORDS.items()
    }
    topic, score = max(scores.items(), key=lambda item: item[1])
    return topic if score > 0 else "general"


def _find_off_topic_terms(lab_data: Dict[str, Any], source_text: str, title: str) -> List[str]:
    source_lower = f"{title}\n{source_text}".lower()
    lab_lower = json.dumps(lab_data, ensure_ascii=False).lower()
    off_topic = []
    for topic, keywords in OFF_TOPIC_TECH_KEYWORDS.items():
        source_has_topic = any(keyword in source_lower for keyword in keywords)
        lab_has_topic = any(keyword in lab_lower for keyword in keywords)
        if lab_has_topic and not source_has_topic:
            off_topic.append(topic)
    return off_topic


# ─── LLM Helper ────────────────────────────────────────────────────────────────

async def _call_llm_json(prompt: str, max_tokens: int = 3000) -> Dict[str, Any]:
    """Helper to call LLM and extract a JSON dictionary or list"""
    exclude_providers = []
    max_retries = 3
    raw = None

    for attempt in range(max_retries):
        try:
            client, model, provider = get_llm_client_and_model(exclude_providers)
            
            def _call():
                resp = client.chat.completions.create(
                    model=model,
                    messages=[{"role": "user", "content": prompt}],
                    temperature=0.2,
                    max_tokens=max_tokens,
                )
                return resp.choices[0].message.content

            raw = await asyncio.to_thread(_call)
            break
        except Exception as e:
            print(f"[LEARN MODULES AI] API Error ({provider}): {e}")
            if provider not in exclude_providers:
                exclude_providers.append(provider)
            if attempt == max_retries - 1:
                raise e
            await asyncio.sleep(1)

    if not raw:
        raise ValueError("Empty response from LLM")

    # Match JSON block
    match = re.search(r"(\{[\s\S]*\}|\[[\s\S]*\])", raw)
    if not match:
        raise ValueError("Response does not contain valid JSON")

    return json.loads(match.group(0))


# ─── Hybrid Grading: Pre-check Syntax ──────────────────────────────────────────

# Common command keywords for rule-based pre-check
_COMMON_COMMANDS = {
    "docker", "git", "kubectl", "npm", "yarn", "pip", "python", "node",
    "nginx", "apache", "systemctl", "service", "apt", "yum", "dnf",
    "ssh", "scp", "rsync", "curl", "wget", "chmod", "chown", "ls", "cd",
    "mkdir", "rm", "cp", "mv", "cat", "grep", "awk", "sed", "find",
    "tar", "zip", "unzip", "ps", "kill", "top", "df", "du",
    "terraform", "ansible", "helm", "vagrant", "make", "gcc",
    "java", "javac", "go", "cargo", "rustc", "dotnet",
    "mysql", "psql", "mongo", "redis-cli", "sqlite3",
    "vim", "nano", "echo", "export", "source", "bash", "sh", "sudo",
}


def _normalize_cmd(cmd: str) -> str:
    if not cmd:
        return ""
    cleaned = cmd.strip().lower()
    cleaned = re.sub(r"^[`'\"#\s]+", "", cleaned)
    cleaned = re.sub(r"[`'\"#\s]+$", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned)
    cleaned = cleaned.rstrip(";")
    return cleaned.strip()


def _pre_check_syntax(
    question: str, 
    expected_answer: str, 
    user_input: str,
    alternative_approaches: Optional[List[str]] = None
) -> Optional[Dict[str, Any]]:
    """
    Rule-based pre-check before calling LLM.
    Returns a result dict if we can determine the answer is correct (fast pass) or clearly wrong (fast fail).
    Returns None if the answer needs LLM evaluation.
    """
    stripped = user_input.strip()

    # 1. Empty or too short input
    if not stripped or len(stripped) < 2:
        return {
            "score": 0,
            "passed": False,
            "feedback": "Bạn chưa nhập câu trả lời. Hãy đọc kỹ đề bài và thử lại nhé!",
            "pre_checked": True,
        }

    # 2. Input is just gibberish (no alphanumeric chars)
    if not re.search(r"[a-zA-Z0-9]", stripped):
        return {
            "score": 0,
            "passed": False,
            "feedback": "Câu trả lời không chứa ký tự hợp lệ. Hãy nhập lệnh hoặc code thực tế.",
            "pre_checked": True,
        }

    # Fast-pass: Exact or highly normalized match
    norm_user = _normalize_cmd(stripped)
    norm_expected = _normalize_cmd(expected_answer)
    
    is_match = (norm_user == norm_expected)
    if not is_match and alternative_approaches:
        for alt in alternative_approaches:
            if norm_user == _normalize_cmd(alt):
                is_match = True
                break
                
    if is_match:
        return {
            "score": 100,
            "passed": True,
            "feedback": "Chính xác! Câu trả lời của bạn hoàn toàn khớp với đáp án của giảng viên. Tuyệt vời!",
            "mentor_tip": "💡 Mẹo: Bạn đã thực hiện đúng cú pháp chuẩn.",
            "pre_checked": True,
        }

    # 3. Extract core keywords from expected answer
    expected_lower = expected_answer.lower()
    user_lower = stripped.lower()

    # Find which known commands appear in expected answer
    expected_commands = {cmd for cmd in _COMMON_COMMANDS if cmd in expected_lower}

    if expected_commands:
        # Check if user used at least one of the expected commands
        user_commands = {cmd for cmd in expected_commands if cmd in user_lower}
        if not user_commands:
            # User didn't use ANY of the expected commands
            missing_cmds = ", ".join(sorted(expected_commands)[:3])
            return {
                "score": 10,
                "passed": False,
                "feedback": f"Câu trả lời của bạn không chứa lệnh/công cụ liên quan đến đề bài. "
                            f"Gợi ý: hãy sử dụng các lệnh như: {missing_cmds}. Đọc lại đề bài và thử lại!",
                "pre_checked": True,
            }

    # 4. If user input looks reasonable, let LLM evaluate
    return None


# ─── Quiz Generation (Adaptive Difficulty) ──────────────────────────────────────

async def generate_quiz_for_job(job_id: str, difficulty: str = "medium") -> List[Dict[str, Any]]:
    """Generates multiple choice quiz questions based on SRT transcript length and difficulty"""
    meta = _load_job_meta(job_id)
    srt_path = meta.get("srt_path")
    if not srt_path or not Path(srt_path).exists():
        raise FileNotFoundError(f"SRT file not found for job {job_id}")

    full_text = _extract_plain_text_from_srt(srt_path)
    word_count = len(full_text.split())

    # Decide quiz size based on length
    if word_count < 1000:
        num_questions = 5
    elif word_count < 3000:
        num_questions = 10
    else:
        num_questions = 15

    diff_cfg = DIFFICULTY_CONFIG.get(difficulty, DIFFICULTY_CONFIG["medium"])
    diff_label = diff_cfg["label"]
    diff_desc = diff_cfg["quiz_desc"]

    prompt = f"""
Bạn là một TRỢ LÝ HỌC TẬP CHUYÊN VỀ IT.
NHIỆM VỤ: Hãy tạo ra một bộ câu hỏi trắc nghiệm khách quan gồm đúng {num_questions} câu hỏi dựa vào nội dung bài giảng bên dưới.

🎯 MỨC ĐỘ KHÓ: {diff_label}
📋 MÔ TẢ MỨC ĐỘ: {diff_desc}

YÊU CẦU:
1. Mỗi câu hỏi phải có đúng 4 phương án lựa chọn (A, B, C, D).
2. Chỉ có duy nhất 1 phương án đúng.
3. Có phần giải thích chi tiết tại sao đúng, tại sao sai.
4. Ngôn ngữ câu hỏi & giải thích: Tiếng Việt (giữ nguyên thuật ngữ IT tiếng Anh).
5. Đảm bảo câu hỏi đúng mức độ "{diff_label}": {diff_desc}
6. Trả về định dạng JSON là một Mảng (Array) các đối tượng có cấu trúc chính xác như sau:

[
  {{
    "question": "Câu hỏi trắc nghiệm số 1...",
    "options": [
      "Phương án A",
      "Phương án B",
      "Phương án C",
      "Phương án D"
    ],
    "answer_index": 0,
    "explanation": "Giải thích chi tiết tại sao phương án được chọn là đúng và các phương án khác sai..."
  }},
  ...
]

ĐÂY LÀ TRANSCRIPT BÀI GIẢNG:
\"\"\"
{full_text}
\"\"\"

Trả về duy nhất JSON hợp lệ, không có markdown wrapper hay text giải thích bên ngoài.
"""

    return await _call_llm_json(prompt)


# ─── Practice Generation (Adaptive Difficulty) ─────────────────────────────────

async def generate_practice_for_job(job_id: str, difficulty: str = "medium") -> List[Dict[str, Any]]:
    """Generates terminal / coding practical exercises based on SRT content and difficulty"""
    meta = _load_job_meta(job_id)
    srt_path = meta.get("srt_path")
    if not srt_path or not Path(srt_path).exists():
        raise FileNotFoundError(f"SRT file not found for job {job_id}")

    full_text = _extract_plain_text_from_srt(srt_path)

    diff_cfg = DIFFICULTY_CONFIG.get(difficulty, DIFFICULTY_CONFIG["medium"])
    diff_label = diff_cfg["label"]
    diff_desc = diff_cfg["practice_desc"]

    prompt = f"""
Bạn là một giảng viên IT. Dựa trên nội dung bài giảng dưới đây, hãy tạo ra từ 3 đến 5 bài tập thực hành gõ lệnh / viết code ngắn (phù hợp gõ vào terminal hoặc trình soạn thảo mini).

🎯 MỨC ĐỘ KHÓ: {diff_label}
📋 MÔ TẢ MỨC ĐỘ: {diff_desc}

YÊU CẦU:
1. Đề bài yêu cầu người học gõ lệnh Linux, Docker, Git, lệnh cấu hình hoặc viết 1 đoạn code ngắn.
2. Có gợi ý (hint) cho người học khi họ gặp khó khăn.
3. Ngôn ngữ: Tiếng Việt, giữ thuật ngữ chuyên ngành.
4. Đảm bảo bài tập đúng mức độ "{diff_label}": {diff_desc}
5. Định dạng JSON trả về là một Mảng (Array) các đối tượng:

[
  {{
    "id": 1,
    "title": "Tiêu đề bài tập 1 (ví dụ: Chạy container Nginx)",
    "question": "Đề bài yêu cầu người dùng gõ lệnh cụ thể làm gì...",
    "expected_answer": "Lệnh chuẩn mong đợi (ví dụ: docker run -d -p 80:80 nginx)",
    "hint": "Gợi ý kỹ thuật giúp người dùng làm bài..."
  }},
  ...
]

TRANSCRIPT BÀI GIẢNG:
\"\"\"
{full_text}
\"\"\"

Trả về duy nhất JSON hợp lệ.
"""

    return await _call_llm_json(prompt)


# ─── Practice Evaluation (Hybrid: Pre-check + LLM) ─────────────────────────────

async def evaluate_practice_response(question: str, expected_answer: str, user_input: str) -> Dict[str, Any]:
    """Evaluates user's response to a practice question with hybrid grading"""

    # Step 1: Rule-based pre-check (fast, free)
    pre_result = _pre_check_syntax(question, expected_answer, user_input)
    if pre_result is not None:
        return pre_result

    # Step 2: LLM semantic evaluation (detailed, paid)
    prompt = f"""
Bạn là một giám khảo chấm thi lập trình / hệ thống tự động. Hãy chấm điểm câu trả lời của người học một cách linh hoạt theo ngữ nghĩa và chức năng, không so khớp chuỗi cứng nhắc.

ĐỀ BÀI:
"{question}"

ĐÁP ÁN THAM KHẢO CHUẨN:
"{expected_answer}"

CÂU TRẢ LỜI CỦA NGƯỜI HỌC:
"{user_input}"

YÊU CẦU:
1. Nếu câu trả lời đúng về mặt chức năng hoặc tương đương về cú pháp lệnh, hãy chấm đỗ (passed = true) và cho điểm cao (80-100).
2. Nếu câu trả lời sai cú pháp nghiêm trọng hoặc sai mục đích đề bài, chấm trượt (passed = false) và cho điểm thấp (<50).
3. Đưa ra lời nhận xét/giải thích chi tiết bằng tiếng Việt giúp người học sửa lỗi.
4. Định dạng JSON trả về chính xác như sau:

{{
  "score": 90,
  "passed": true,
  "feedback": "Nhận xét chi tiết về câu trả lời của bạn, giải thích lỗi sai hoặc khen ngợi nếu viết tối ưu..."
}}

Trả về duy nhất JSON hợp lệ.
"""

    return await _call_llm_json(prompt, max_tokens=1000)


# ─── Scenario Lab Generation (Enhanced AI Mentor) ──────────────────────────────

async def generate_scenario_lab(job_ids: List[str]) -> Dict[str, Any]:
    """Generates a cohesive multi-step scenario lab with open-ended solutions"""
    combined_transcripts = []
    lesson_titles = []
    for jid in job_ids:
        try:
            meta = _load_job_meta(jid)
            srt_path = meta.get("srt_path")
            title = meta.get("video_filename") or meta.get("srt_filename") or jid
            lesson_titles.append(title)
            if srt_path and Path(srt_path).exists():
                text = _extract_plain_text_from_srt(srt_path)
                combined_transcripts.append(f"Lesson title: {title}\nJob ID: {jid}\nTranscript:\n{text[:8000]}")
        except Exception:
            pass

    combined_text = "\n\n".join(combined_transcripts)
    title_text = " | ".join(lesson_titles)
    lesson_topic = _detect_lesson_topic(combined_text, title_text)
    source_lower = f"{title_text}\n{combined_text}".lower()
    absent_topics = [
        topic for topic, keywords in OFF_TOPIC_TECH_KEYWORDS.items()
        if topic != lesson_topic and not any(keyword in source_lower for keyword in keywords)
    ]
    absent_topics_text = ", ".join(absent_topics) if absent_topics else "none"

    prompt = f"""
Bạn là một mentor lập trình/IT. Hãy thiết kế một LAB THỰC HÀNH bám sát 100% nội dung bài học hiện tại.

LESSON TITLES:
{title_text}

DETECTED MAIN TOPIC: {lesson_topic}

📌 YÊU CẦU QUAN TRỌNG:
- Kịch bản phải dựa trực tiếp vào transcript bên dưới, không dùng kiến thức từ bài khác.
- Nếu bài học là NestJS/Nest, lab phải xoay quanh NestJS module, controller, provider, decorator, dependency injection, service, route hoặc cấu trúc project liên quan.
- KHÔNG đưa Docker/Kubernetes/Terraform/AWS vào lab nếu transcript không nhắc tới chúng.
- Các topic không xuất hiện trong transcript/title: {absent_topics_text}. Không được dùng các topic này trong title, scenario, instruction, expected_answer hoặc hint.
- Kịch bản phải mang tính thực tế, nhưng vẫn đúng chủ đề bài học.
- Mỗi bước phải có NHIỀU CÁCH GIẢI QUYẾT hợp lệ (không chỉ 1 đáp án cứng).
- Bước sau KẾ THỪA kết quả bước trước, tạo thành luồng công việc liên mạch.

YÊU CẦU CHI TIẾT:
1. Thiết kế từ 3 đến 5 bước (Steps) thực hành liên tiếp tùy theo độ phức tạp của kiến thức.
2. Mỗi bước yêu cầu người dùng gõ lệnh, viết code ngắn, tạo file, sửa class/module/controller/service, hoặc cấu hình đúng với nội dung transcript.
3. Mỗi bước phải có:
   - Mục tiêu học tập rõ ràng (learning_objective)
   - Đáp án tham khảo chính (expected_answer) 
   - 2-3 cách giải thay thế cũng đúng (alternative_approaches)
   - Gợi ý (hint) cho từng bước - gợi ý KHÁI QUÁT, không cho đáp án trực tiếp
4. Trả về cấu trúc JSON chính xác như sau:

{{
  "title": "Tiêu đề Lab tổng hợp hấp dẫn",
  "scenario": "Mô tả kịch bản/vai trò thực tế chi tiết, có bối cảnh doanh nghiệp cụ thể, tạo hứng thú cho người học...",
  "steps": [
    {{
      "step_id": 1,
      "title": "Tiêu đề bước 1",
      "learning_objective": "Sau bước này, người học sẽ hiểu và làm được...",
      "instruction": "Mô tả chi tiết nhiệm vụ bước 1 cần làm và yêu cầu gõ lệnh gì...",
      "expected_answer": "Lệnh chuẩn mong đợi (cách giải chính)",
      "alternative_approaches": [
        "Cách giải thay thế 1 cũng hợp lệ",
        "Cách giải thay thế 2 cũng hợp lệ"
      ],
      "hint": "Gợi ý kỹ thuật khái quát cho bước 1 (KHÔNG cho đáp án)..."
    }},
    ...
  ]
}}

TÀI LIỆU BÀI GIẢNG ĐỂ DỰA VÀO:
\"\"\"
{combined_text}
\"\"\"

Trả về duy nhất JSON hợp lệ.
"""

    last_error = None
    for attempt in range(2):
        lab_data = await _call_llm_json(prompt, max_tokens=4000)
        lab_data["metadata"] = {
            "prompt_version": LAB_PROMPT_VERSION,
            "job_ids": job_ids,
            "lesson_titles": lesson_titles,
            "detected_topic": lesson_topic,
        }
        off_topic = _find_off_topic_terms(lab_data, combined_text, title_text)
        if not off_topic:
            return lab_data

        last_error = f"Generated lab is off-topic: {', '.join(off_topic)}"
        prompt += f"""

LẦN TRƯỚC OUTPUT BỊ SAI VÌ LẠC CHỦ ĐỀ: {', '.join(off_topic)}.
Hãy tạo lại lab, tuyệt đối không dùng các chủ đề đó nếu transcript không nhắc đến.
"""

    raise ValueError(last_error or "Generated lab is not grounded in the lesson transcript")


# ─── Lab Step Evaluation (Enhanced AI Mentor) ──────────────────────────────────

async def evaluate_lab_response(
    instruction: str,
    expected_answer: str,
    user_input: str,
    alternative_approaches: List[str] = None,
    attempt_count: int = 1,
) -> Dict[str, Any]:
    """Evaluates response for a lab step with mentor personality and multi-solution support"""

    # Pre-check for clearly invalid input
    pre_result = _pre_check_syntax(instruction, expected_answer, user_input, alternative_approaches)
    if pre_result is not None:
        if "mentor_tip" not in pre_result:
            pre_result["mentor_tip"] = "💡 Hãy đọc kỹ đề bài và xác định công cụ/lệnh nào cần sử dụng trước khi viết câu trả lời."
        return pre_result

    alternatives_text = ""
    if alternative_approaches:
        alts = "\n".join([f"  - {a}" for a in alternative_approaches])
        alternatives_text = f"""
CÁC CÁCH GIẢI THAY THẾ CŨNG HỢP LỆ:
{alts}
"""

    mentor_tone = ""
    if attempt_count == 1:
        mentor_tone = "Đây là lần thử đầu tiên. Hãy nhận xét chi tiết và khuyến khích người học."
    elif attempt_count == 2:
        mentor_tone = "Đây là lần thử thứ 2. Hãy chỉ ra lỗi cụ thể hơn và gợi ý hướng sửa rõ ràng hơn."
    else:
        mentor_tone = f"Đây là lần thử thứ {attempt_count}. Hãy rất cụ thể trong gợi ý, gần như chỉ ra cách làm đúng (nhưng vẫn để người học tự hoàn thành bước cuối)."

    prompt = f"""
Bạn là một MENTOR SENIOR DEVOPS với phong cách giảng dạy thân thiện, kiên nhẫn nhưng chuyên nghiệp.
Bạn đang chấm bài Lab thực hành cho một học viên.

ĐỀ BÀI BƯỚC NÀY:
"{instruction}"

ĐÁP ÁN THAM KHẢO CHÍNH:
"{expected_answer}"
{alternatives_text}

CÂU TRẢ LỜI CỦA HỌC VIÊN:
"{user_input}"

{mentor_tone}

YÊU CẦU ĐÁNH GIÁ:
1. So sánh câu trả lời với ĐÁP ÁN CHÍNH và CÁC CÁCH GIẢI THAY THẾ. Nếu câu trả lời tương đương chức năng với BẤT KỲ cách nào → passed = true.
2. Nếu ĐÚNG: Khen ngợi, giải thích tại sao cách này hiệu quả. Gợi ý cách tối ưu hơn nếu có (mentor_tip).
3. Nếu SAI: Chỉ ra lỗi CỤ THỂ. KHÔNG cho đáp án trực tiếp. Gợi ý hướng sửa để học viên tự khám phá.
4. Luôn đưa ra mentor_tip: mẹo nâng cao hoặc best practice liên quan đến bước này.

Định dạng JSON trả về:
{{
  "score": 85,
  "passed": true,
  "feedback": "Nhận xét chi tiết từ Mentor về câu trả lời...",
  "mentor_tip": "💡 Mẹo nâng cao: trong production thực tế, bạn nên..."
}}

Trả về duy nhất JSON hợp lệ.
"""

    return await _call_llm_json(prompt, max_tokens=1500)


# ─── Progressive Lab Hint ──────────────────────────────────────────────────────

async def get_lab_hint_progressive(
    instruction: str,
    expected_answer: str,
    hint: str,
    attempt_count: int = 1,
) -> Dict[str, Any]:
    """Generates progressively more specific hints based on attempt count"""

    if attempt_count <= 1:
        # Level 1: Conceptual hint (use the built-in hint)
        return {
            "level": 1,
            "hint": hint,
            "message": "Gợi ý khái niệm chung",
        }

    if attempt_count == 2:
        # Level 2: More specific - mention tools/commands
        prompt = f"""
Bạn là Mentor IT. Học viên đang làm bước thực hành sau và cần gợi ý CỤ THỂ HƠN (lần gợi ý thứ 2).

ĐỀ BÀI: "{instruction}"
ĐÁP ÁN THAM KHẢO: "{expected_answer}"

Hãy đưa ra gợi ý CỤ THỂ HƠN gợi ý ban đầu:
- Đề cập tên lệnh/tool cần sử dụng
- Gợi ý cấu trúc lệnh (nhưng KHÔNG cho đầy đủ tham số)
- Ví dụ: "Sử dụng lệnh docker run với flag -d và -p..."

Trả về JSON:
{{
  "hint": "Gợi ý cụ thể hơn ở đây..."
}}

Trả về duy nhất JSON hợp lệ.
"""
        result = await _call_llm_json(prompt, max_tokens=500)
        return {
            "level": 2,
            "hint": result.get("hint", hint),
            "message": "Gợi ý cụ thể hơn (tên lệnh, công cụ)",
        }

    # Level 3+: Almost the answer
    prompt = f"""
Bạn là Mentor IT. Học viên đang bị kẹt ở bước này đã {attempt_count} lần và cần gợi ý RẤT CỤ THỂ.

ĐỀ BÀI: "{instruction}"  
ĐÁP ÁN THAM KHẢO: "{expected_answer}"

Hãy đưa ra gợi ý GẦN NHƯ ĐÁP ÁN, chỉ để trống 1-2 tham số quan trọng để học viên tự điền:
- Cho cấu trúc lệnh đầy đủ nhưng thay 1-2 giá trị bằng dấu ___
- Ví dụ: "docker run -d -p ___:___ nginx"

Trả về JSON:
{{
  "hint": "Gợi ý gần như đáp án ở đây..."
}}

Trả về duy nhất JSON hợp lệ.
"""
    result = await _call_llm_json(prompt, max_tokens=500)
    return {
        "level": 3,
        "hint": result.get("hint", expected_answer),
        "message": "Gợi ý chi tiết (gần đáp án)",
    }
