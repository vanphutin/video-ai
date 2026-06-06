import os
from typing import List, Dict
import asyncio
import re
from utils.llm_client import get_llm_client_and_model


# Dictionary of common IT terms (Vietnamese -> English)
IT_TERMS_MAPPING = {
    # Docker & Container
    "docker soạn": "docker compose",
    "docker-soạn": "docker-compose",
    "thùng chứa": "container",
    "hình ảnh": "image",
    "sổ đăng ký": "registry",
    
    # Terminal & Command
    "thiết bị đầu cuối": "terminal",
    "dòng lệnh": "command line",
    "giao diện dòng lệnh": "CLI",
    "vỏ": "shell",
    "lệnh": "command",
    
    # Files & Folders
    "tập tin": "file",
    "thư mục": "folder",
    "đường dẫn": "path",
    "thư mục": "directory",
    
    # Services & API
    "dịch vụ": "service",
    "giao diện lập trình ứng dụng": "API",
    "yêu cầu": "request",
    "phản hồi": "response",
    "điểm cuối": "endpoint",
    
    # Server & Architecture
    "máy chủ": "server",
    "máy khách": "client",
    "phụ trợ": "backend",
    "giao diện người dùng": "frontend",
    "cơ sở dữ liệu": "database",
    
    # Development
    "gói": "package",
    "mô-đun": "module",
    "thư viện": "library",
    "phụ thuộc": "dependency",
    "kho lưu trữ": "repository",
    "mã nguồn": "source code",
    
    # DevOps & Cloud
    "triển khai": "deployment",
    "môi trường": "environment",
    "đám mây": "cloud",
    "tài nguyên": "resource",
    "bộ chứa": "container",
    
    # Version Control
    "kho": "repository",
    "nhánh": "branch",
    "cam kết": "commit",
    "kéo": "pull",
    "đẩy": "push",
    "hợp nhất": "merge",
    
    # Programming
    "biến": "variable",
    "hàm": "function",
    "lớp": "class",
    "đối tượng": "object",
    "mảng": "array",
    "chuỗi": "string",
    
    # Network
    "mạng": "network",
    "cổng": "port",
    "giao thức": "protocol",
    "địa chỉ IP": "IP address",
    "tên miền": "domain",
    
    # Testing
    "thử nghiệm": "test",
    "gỡ lỗi": "debug",
    "lỗi": "bug",
    "sửa lỗi": "bugfix",
}

# Common IT terms to preserve (English)
IT_TERMS_TO_PRESERVE = [
    "docker", "container", "image", "registry", "compose",
    "terminal", "CLI", "shell", "command", "bash",
    "file", "folder", "path", "directory",
    "service", "API", "endpoint", "request", "response",
    "server", "client", "backend", "frontend", "database",
    "package", "module", "library", "repository", "dependency",
    "deployment", "environment", "cloud", "resource",
    "branch", "commit", "pull", "push", "merge",
    "variable", "function", "class", "object", "array", "string",
    "network", "port", "protocol", "IP", "domain",
    "test", "debug", "bug", "bugfix",
    "kubernetes", "k8s", "nginx", "redis", "mongodb",
    "react", "vue", "angular", "node", "npm", "yarn",
    "git", "github", "gitlab", "bitbucket",
    "AWS", "Azure", "GCP", "S3", "EC2", "Lambda",
    "HTML", "CSS", "JavaScript", "TypeScript", "Python", "Java",
    "JSON", "XML", "YAML", "SQL", "NoSQL",
    "REST", "GraphQL", "gRPC", "WebSocket",
    "CI/CD", "DevOps", "Agile", "Scrum",
]


def detect_language(text: str) -> str:
    """Detect if text is primarily Vietnamese or English"""
    vietnamese_chars = "àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ"
    
    viet_count = sum(1 for c in text.lower() if c in vietnamese_chars)
    total_alpha = sum(1 for c in text if c.isalpha())
    
    if total_alpha == 0:
        return "unknown"
    
    viet_ratio = viet_count / total_alpha
    
    # If more than 10% Vietnamese characters, consider it Vietnamese
    return "vi" if viet_ratio > 0.1 else "en"


def auto_replace_it_terms(text: str) -> str:
    """Automatically replace Vietnamese IT terms with English"""
    result = text
    
    # Sort by length (longest first) to avoid partial replacements
    sorted_terms = sorted(IT_TERMS_MAPPING.items(), key=lambda x: len(x[0]), reverse=True)
    
    for viet_term, eng_term in sorted_terms:
        # Case-insensitive replacement
        pattern = re.compile(re.escape(viet_term), re.IGNORECASE)
        result = pattern.sub(eng_term, result)
    
    return result


async def rewrite_subtitles(subtitles: List[Dict], pm, job_id: str) -> List[Dict]:
    """Rewrite subtitles using dynamic LLM (OpenAI or Groq) - handles both VI->EN terms and EN->VI translation"""
    
    client, model, provider = get_llm_client_and_model()
    
    print("=" * 80)
    print(f"[AI REWRITER] Starting AI rewriting process using {provider.upper()}...")
    print(f"[AI REWRITER] Total subtitles to process: {len(subtitles)}")
    
    # Detect language from first few subtitles
    sample_text = " ".join([sub['text'] for sub in subtitles[:5]])
    detected_lang = detect_language(sample_text)
    print(f"[AI REWRITER] Detected language: {detected_lang.upper()}")
    print(f"[AI REWRITER] {provider.upper()} Model: {model}")
    print("=" * 80)

    
    try:
        batch_size = 25
        batches = [subtitles[i:i + batch_size] for i in range(0, len(subtitles), batch_size)]
        total_batches = len(batches)
        
        completed_batches = 0
        ai_success_count = 0
        dict_fallback_count = 0
        
        exclude_providers = []
        llm_semaphore = asyncio.Semaphore(3)
        
        async def process_batch(batch: List[Dict], batch_idx: int) -> List[Dict]:
            nonlocal completed_batches, ai_success_count, dict_fallback_count, exclude_providers
            
            input_text = "\n".join([
                f"{sub['index']}. {sub['text']}"
                for sub in batch
            ])
            
            print(f"\n{'='*60}")
            print(f"[AI REWRITER] Processing batch {batch_idx}/{total_batches}")
            print(f"[AI REWRITER] Batch size: {len(batch)} subtitles")
            print(f"[AI REWRITER] Input preview:")
            for sub in batch[:2]:
                print(f"  - [{sub['index']}] {sub['text'][:60]}...")
            print(f"{'='*60}")

            # Create appropriate prompt based on detected language
            if detected_lang == "en":
                # ENGLISH -> VIETNAMESE (preserve IT terms)
                it_terms_list = ", ".join(IT_TERMS_TO_PRESERVE[:50])
                prompt = f"""Bạn là GIẢNG VIÊN IT người Việt, đang GIẢNG BÀI TRỰC TIẾP cho sinh viên.
Nhiệm vụ của bạn là DỊCH SUBTITLE từ TIẾNG ANH sang TIẾNG VIỆT theo PHONG CÁCH NÓI.

⚠️ QUY TẮC BẮT BUỘC
- DỊCH sang tiếng Việt TỰ NHIÊN, dễ nghe
- GIỮ NGUYÊN 100% THUẬT NGỮ IT bằng TIẾNG ANH (KHÔNG dịch)
- KHÔNG giải thích, KHÔNG thêm thông tin
- KHÔNG dùng văn viết học thuật
- GIỮ NGUYÊN số index của subtitle

🎙️ PHONG CÁCH GIẢNG VIÊN (RẤT QUAN TRỌNG)
- Dịch như LỜI NÓI, không phải văn bản
- Câu NGẮN – RÕ – DỄ HIỂU
- Ưu tiên cách nói:
  • "giờ mình..."
  • "tiếp theo..."
  • "ở đây mình..."
  • "đơn giản là..."
- TRÁNH các từ: "tiến hành", "thực hiện", "triển khai một cách"

⏱️ ĐỘ DÀI SUBTITLE
- Bản dịch KHÔNG dài hơn bản gốc quá 20%
- Nếu câu dài → tách tự nhiên bằng dấu phẩy
- KHÔNG gộp nhiều ý vào một câu dài

🔒 THUẬT NGỮ IT PHẢI GIỮ NGUYÊN
{it_terms_list}

✅ VÍ DỤ ĐÚNG
Input: "1. Now we're going to create a new docker container"
Output: "1. Giờ mình tạo một container docker mới"

Input: "2. Open the terminal and type docker compose up"
Output: "2. Mở terminal lên rồi gõ docker compose up"

Input: "3. This service will run on the backend server"
Output: "3. Service này chạy ở backend server"

Input: "4. Install the dependencies using npm install"
Output: "4. Cài các dependency bằng npm install"

❌ VÍ DỤ SAI
❌ "Chúng ta sẽ tiến hành việc tạo một container docker mới"
❌ "Thực hiện mở thiết bị đầu cuối"
❌ "Dịch vụ này sẽ được vận hành trên máy chủ phụ trợ"

🎯 FORMAT OUTPUT
- Mỗi dòng đúng format: "index. nội dung"
- CHỈ trả về kết quả
- KHÔNG markdown
- KHÔNG giải thích

INPUT:
{input_text}

OUTPUT:
"""
            else:
                # VIETNAMESE -> VIETNAMESE (standardize IT terms)
                prompt = f"""Bạn là GIẢNG VIÊN IT người Việt, đang GIẢNG BÀI TRỰC TIẾP cho sinh viên.
Nhiệm vụ của bạn là CHUẨN HÓA các thuật ngữ IT tiếng Anh trong SUBTITLE tiếng Việt.

⚠️ QUY TẮC BẮT BUỘC
- GIỮ NGUYÊN các từ tiếng Việt đã tự nhiên.
- Chỉ thay thế các thuật ngữ IT tiếng Việt thô kệch hoặc sai lệch thành THUẬT NGỮ TIẾNG ANH CHUẨN.
- KHÔNG giải thích, KHÔNG thêm thông tin.
- KHÔNG được dịch các thuật ngữ IT chuẩn sang tiếng Việt (ví dụ: giữ nguyên "Docker", "Server", "API", "Database", "Frontend", "Backend", "Repository").
- GIỮ NGUYÊN số index của subtitle.

✅ VÍ DỤ ĐÚNG
Input: "1. Chúng ta sẽ tiến hành tạo một cái thùng chứa docker mới"
Output: "1. Giờ mình tạo một docker container mới"

Input: "2. Mở cái dòng lệnh lên và gõ docker compose up"
Output: "2. Mở terminal lên rồi gõ docker compose up"

Input: "3. Dịch vụ này sẽ chạy trên máy chủ phía sau"
Output: "3. Service này chạy ở backend server"

🎯 FORMAT OUTPUT
- Mỗi dòng đúng format: "index. nội dung"
- CHỈ trả về kết quả
- KHÔNG markdown
- KHÔNG giải thích

INPUT:
{input_text}

OUTPUT:
"""

            max_retries = 3
            response_text = None
            used_ai = False

            for attempt in range(max_retries):
                try:
                    current_client, current_model, current_provider = get_llm_client_and_model(exclude_providers)
                    print(f"[AI REWRITER] Calling {current_provider.upper()} API (batch {batch_idx}, attempt {attempt+1}/{max_retries})...")
                    
                    async with llm_semaphore:
                        resp = await asyncio.to_thread(
                            current_client.chat.completions.create,
                            model=current_model,
                            messages=[{"role": "user", "content": prompt}],
                            temperature=0.2,
                            max_tokens=4000
                        )
                    
                    response_text = resp.choices[0].message.content
                    used_ai = True
                    ai_success_count += 1
                    print(f"[AI REWRITER] SUCCESS: Batch {batch_idx} Response received successfully via {current_provider.upper()}!")
                    break
                    
                except Exception as e:
                    try:
                        _, _, failed_provider = get_llm_client_and_model(exclude_providers)
                    except Exception:
                        failed_provider = "LLM"
                        
                    print(f"[AI REWRITER] ERROR: {failed_provider.upper()} API error batch {batch_idx} (attempt {attempt+1}): {e}")
                    
                    error_msg = str(e).lower()
                    if "deploymentnotfound" in error_msg or "not found" in error_msg or "404" in error_msg or "unauthorized" in error_msg or "401" in error_msg:
                        print(f"[AI REWRITER] WARNING: Permanent error with {failed_provider.upper()}. Excluding from future attempts.")
                        if failed_provider not in exclude_providers:
                            exclude_providers.append(failed_provider)
                            
                    if attempt == max_retries - 1:
                        print(f"[AI REWRITER] WARNING: Batch {batch_idx} All AI attempts failed - using dictionary fallback")
                        dict_fallback_count += len(batch)
                        
                        fallback_batch = []
                        for sub in batch:
                            if detected_lang == "vi":
                                replaced_text = auto_replace_it_terms(sub['text'])
                            else:
                                replaced_text = sub['text']
                            
                            fallback_batch.append({
                                "index": sub["index"],
                                "text": replaced_text,
                                "start_ms": sub["start_ms"],
                                "end_ms": sub["end_ms"]
                            })
                        completed_batches += 1
                        progress = 20 + int((completed_batches / total_batches) * 20)
                        await pm.update(job_id, progress, f"AI: {completed_batches}/{total_batches} nhóm")
                        return fallback_batch
                    await asyncio.sleep(1)

            # Parse AI output
            batch_rewritten = []
            parsed_count = 0
            lines = response_text.strip().split("\n")

            for line in lines:
                line = line.strip()
                if not line or line.startswith("#") or line.startswith("-"):
                    continue
                    
                if ". " in line:
                    try:
                        idx_str, text = line.split(". ", 1)
                        idx = int(idx_str.strip())
                        original = next((s for s in batch if s["index"] == idx), None)
                        
                        if original:
                            cleaned_text = text.strip()
                            if detected_lang == "vi":
                                final_text = auto_replace_it_terms(cleaned_text)
                            else:
                                final_text = cleaned_text
                            
                            batch_rewritten.append({
                                "index": idx,
                                "text": final_text,
                                "start_ms": original["start_ms"],
                                "end_ms": original["end_ms"]
                            })
                            parsed_count += 1
                                
                    except Exception as e:
                        print(f"[WARNING] Parse error batch {batch_idx} on line '{line}': {e}")
                        continue
            
            # If parsing failed completely, fallback
            if parsed_count == 0:
                print(f"[AI REWRITER] ⚠️ Batch {batch_idx} parsing failed completely. Using fallback.")
                batch_rewritten = []
                for sub in batch:
                    if detected_lang == "vi":
                        replaced_text = auto_replace_it_terms(sub['text'])
                    else:
                        replaced_text = sub['text']
                    batch_rewritten.append({
                        "index": sub["index"],
                        "text": replaced_text,
                        "start_ms": sub["start_ms"],
                        "end_ms": sub["end_ms"]
                    })
            
            completed_batches += 1
            progress = 20 + int((completed_batches / total_batches) * 20)
            await pm.update(job_id, progress, f"AI: {completed_batches}/{total_batches} nhóm")
            return batch_rewritten

        # Run all batches concurrently
        tasks = [process_batch(batches[idx], idx + 1) for idx in range(total_batches)]
        results = await asyncio.gather(*tasks)
        
        # Flatten results
        rewritten = []
        for batch_res in results:
            rewritten.extend(batch_res)
            
        # Sort by index to maintain correct order
        rewritten.sort(key=lambda x: x["index"])

        # Final summary
        print("\n" + "=" * 80)
        print("[AI REWRITER] SUCCESS: REWRITING COMPLETED!")
        print(f"[AI REWRITER] Mode: {'EN->VI Translation' if detected_lang == 'en' else 'VI->EN IT Terms'}")
        print(f"[AI REWRITER] Total processed: {len(rewritten)}/{len(subtitles)} subtitles")
        print(f"[AI REWRITER] AI successful batches: {ai_success_count}")
        print(f"[AI REWRITER] Dictionary fallback: {dict_fallback_count} subtitles")
        print("=" * 80 + "\n")
        
        return rewritten

    except Exception as e:
        print("\n" + "!" * 80)
        print(f"[AI REWRITER] CRITICAL ERROR: {e}")
        print(f"[AI REWRITER] Error type: {type(e).__name__}")
        import traceback
        traceback.print_exc()
        print("!" * 80)
        
        # Emergency Fallback
        fallback_result = []
        for sub in subtitles:
            if detected_lang == "vi":
                replaced_text = auto_replace_it_terms(sub['text'])
            else:
                replaced_text = sub['text']
            
            fallback_result.append({
                "index": sub["index"],
                "text": replaced_text,
                "start_ms": sub["start_ms"],
                "end_ms": sub["end_ms"]
            })
        return fallback_result