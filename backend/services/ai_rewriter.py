import os
from groq import Groq
from typing import List, Dict
import asyncio
import re

groq_client = Groq(api_key=os.getenv("GROQ_API_KEY"))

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
    """Rewrite subtitles using Groq - handles both VI->EN terms and EN->VI translation"""
    
    print("=" * 80)
    print("[AI REWRITER] Starting AI rewriting process...")
    print(f"[AI REWRITER] Total subtitles to process: {len(subtitles)}")
    
    # Detect language from first few subtitles
    sample_text = " ".join([sub['text'] for sub in subtitles[:5]])
    detected_lang = detect_language(sample_text)
    print(f"[AI REWRITER] Detected language: {detected_lang.upper()}")
    print(f"[AI REWRITER] Groq API Key present: {bool(os.getenv('GROQ_API_KEY'))}")
    print("=" * 80)
    
    try:
        batch_size = 10
        rewritten = []
        ai_success_count = 0
        dict_fallback_count = 0
        
        for i in range(0, len(subtitles), batch_size):
            batch = subtitles[i:i + batch_size]

            input_text = "\n".join([
                f"{sub['index']}. {sub['text']}"
                for sub in batch
            ])
            
            print(f"\n{'='*60}")
            print(f"[AI REWRITER] Processing batch {i//batch_size + 1}/{(len(subtitles)-1)//batch_size + 1}")
            print(f"[AI REWRITER] Batch size: {len(batch)} subtitles")
            print(f"[AI REWRITER] Input preview:")
            for sub in batch[:2]:
                print(f"  - [{sub['index']}] {sub['text'][:60]}...")
            print(f"{'='*60}")

            # Create appropriate prompt based on detected language
            if detected_lang == "en":
                # ENGLISH -> VIETNAMESE (preserve IT terms)
                it_terms_list = ", ".join(IT_TERMS_TO_PRESERVE[:50])
                
                prompt = f"""Bạn là chuyên gia DỊCH SUBTITLE từ TIẾNG ANH sang TIẾNG VIỆT cho nội dung CÔNG NGHỆ IT.

⚠️ QUY TẮC QUAN TRỌNG NHẤT:
- DỊCH toàn bộ câu từ tiếng Anh sang tiếng Việt TỰ NHIÊN
- GIỮ NGUYÊN 100% thuật ngữ IT bằng tiếng Anh (KHÔNG dịch sang tiếng Việt)
- KHÔNG thêm giải thích, KHÔNG thêm thông tin
- Dịch theo phong cách giảng dạy, dễ hiểu, thân thiện

🔒 THUẬT NGỮ IT PHẢI GIỮ NGUYÊN (KHÔNG DỊCH):
{it_terms_list}

✅ VÍ DỤ ĐÚNG:
Input: "1. Now we're going to create a new docker container"
Output: "1. Bây giờ chúng ta sẽ tạo một container docker mới"

Input: "2. Open the terminal and type docker compose up"
Output: "2. Mở terminal và gõ lệnh docker compose up"

Input: "3. This service will run on the backend server"
Output: "3. Service này sẽ chạy trên server backend"

Input: "4. Install the dependencies using npm install"
Output: "4. Cài đặt các dependency bằng lệnh npm install"

❌ VÍ DỤ SAI:
Input: "1. We need to install this library"
Output SAI: "1. Chúng ta cần cài đặt thư viện này" ← KHÔNG được dịch "library" thành "thư viện"!
Output ĐÚNG: "1. Chúng ta cần cài đặt library này"

🎯 FORMAT OUTPUT:
- Mỗi dòng: "index. text"
- Giữ nguyên số index
- CHỈ trả về kết quả, KHÔNG giải thích

INPUT:
{input_text}

OUTPUT:"""

            else:
                # VIETNAMESE -> ENGLISH IT TERMS (existing logic)
                it_terms_examples = "\n".join([
                    f"- \"{viet}\" → \"{eng}\""
                    for viet, eng in list(IT_TERMS_MAPPING.items())[:30]
                ])

                prompt = f"""Bạn là chuyên gia CHUẨN HÓA SUBTITLE cho nội dung CÔNG NGHỆ IT.

⚠️ QUY TẮC QUAN TRỌNG NHẤT:
- Mọi thuật ngữ IT trong tiếng Việt PHẢI được chuyển sang tiếng Anh
- GIỮ NGUYÊN cấu trúc câu tiếng Việt, CHỈ thay thế thuật ngữ IT
- KHÔNG dịch toàn bộ câu sang tiếng Anh
- KHÔNG thêm giải thích, KHÔNG thêm thông tin

📋 NHIỆM VỤ:
1. Tìm tất cả thuật ngữ IT bằng tiếng Việt trong câu
2. Thay thế chúng bằng thuật ngữ tiếng Anh chính xác
3. Sửa ngữ pháp và chính tả nếu có lỗi
4. Giữ nguyên số lượng dòng (mỗi dòng = 1 subtitle)

📚 DANH SÁCH THUẬT NGỮ IT PHẢI CHUYỂN ĐỔI:
{it_terms_examples}

✅ VÍ DỤ ĐÚNG:
Input: "1. Bây giờ chúng ta sẽ tạo một thùng chứa docker mới"
Output: "1. Bây giờ chúng ta sẽ tạo một container docker mới"

Input: "2. Mở thiết bị đầu cuối và gõ lệnh docker soạn lên"
Output: "2. Mở terminal và gõ lệnh docker compose up"

Input: "3. Dịch vụ này sẽ chạy trên máy chủ phụ trợ"
Output: "3. Service này sẽ chạy trên server backend"

❌ VÍ DỤ SAI:
Input: "1. Chúng ta cần cài đặt thư viện này"
Output SAI: "1. We need to install this library" ← KHÔNG ĐƯỢC dịch cả câu!
Output ĐÚNG: "1. Chúng ta cần cài đặt library này"

🎯 FORMAT OUTPUT:
- Mỗi dòng: "index. text"
- Giữ nguyên số index
- CHỈ trả về kết quả, KHÔNG giải thích

INPUT:
{input_text}

OUTPUT:"""

            # Retry Groq API
            max_retries = 3
            response_text = None
            used_ai = False

            for attempt in range(max_retries):
                try:
                    print(f"\n[AI REWRITER] 🤖 Calling Groq API (attempt {attempt+1}/{max_retries})...")
                    print(f"[AI REWRITER] Mode: {'EN→VI Translation' if detected_lang == 'en' else 'VI→EN IT Terms'}")
                    print(f"[AI REWRITER] Model: llama-3.3-70b-versatile")
                    print(f"[AI REWRITER] Temperature: 0.2")
                    
                    resp = await asyncio.to_thread(
                        groq_client.chat.completions.create,
                        model="llama-3.3-70b-versatile",
                        messages=[{"role": "user", "content": prompt}],
                        temperature=0.2,
                        max_tokens=2000
                    )
                    
                    response_text = resp.choices[0].message.content
                    used_ai = True
                    ai_success_count += 1
                    
                    print(f"[AI REWRITER] ✅ AI Response received successfully!")
                    print(f"[AI REWRITER] Response length: {len(response_text)} characters")
                    print(f"[AI REWRITER] Response preview:")
                    print("-" * 60)
                    print(response_text[:300] + "..." if len(response_text) > 300 else response_text)
                    print("-" * 60)
                    break
                    
                except Exception as e:
                    print(f"[AI REWRITER] ❌ Groq API error (attempt {attempt+1}): {e}")
                    print(f"[AI REWRITER] Error type: {type(e).__name__}")
                    
                    if attempt == max_retries - 1:
                        print("[AI REWRITER] ⚠️ All AI attempts failed - using dictionary fallback")
                        dict_fallback_count += len(batch)
                        # Fallback: Use dictionary-based replacement (only for VI->EN)
                        for sub in batch:
                            if detected_lang == "vi":
                                replaced_text = auto_replace_it_terms(sub['text'])
                            else:
                                replaced_text = sub['text']  # Keep original for EN
                            
                            rewritten.append({
                                "index": sub["index"],
                                "text": replaced_text,
                                "start_ms": sub["start_ms"],
                                "end_ms": sub["end_ms"]
                            })
                            print(f"[DICT FALLBACK] [{sub['index']}] {sub['text'][:40]}... → {replaced_text[:40]}...")
                        response_text = None
                    await asyncio.sleep(1)

            if not response_text:
                continue

            # Parse AI output
            print(f"\n[AI REWRITER] 🔍 Parsing AI output...")
            lines = response_text.strip().split("\n")
            parsed_count = 0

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
                            # Clean the text
                            cleaned_text = text.strip()
                            
                            # Apply dictionary-based replacement as backup (only for VI->EN mode)
                            if detected_lang == "vi":
                                final_text = auto_replace_it_terms(cleaned_text)
                            else:
                                final_text = cleaned_text
                            
                            rewritten.append({
                                "index": idx,
                                "text": final_text,
                                "start_ms": original["start_ms"],
                                "end_ms": original["end_ms"]
                            })
                            
                            parsed_count += 1
                            
                            # Show comparison
                            if original['text'] != final_text:
                                print(f"[AI REWRITE] [{idx}]")
                                print(f"  BEFORE: {original['text']}")
                                print(f"  AFTER:  {final_text}")
                            else:
                                print(f"[AI REWRITE] [{idx}] No changes needed")
                                
                    except Exception as e:
                        print(f"[WARNING] Parse error on line '{line}': {e}")
                        continue
            
            print(f"[AI REWRITER] ✅ Successfully parsed {parsed_count}/{len(batch)} subtitles from AI output")
            
            if used_ai and parsed_count == 0:
                print(f"[AI REWRITER] ⚠️ WARNING: AI returned response but parsing failed!")
                print(f"[AI REWRITER] Raw response: {response_text[:500]}")

            progress = 20 + int((i + batch_size) / len(subtitles) * 20)
            await pm.update(job_id, progress, f"AI: {min(i+batch_size, len(subtitles))}/{len(subtitles)}")
            
            # Small delay between batches
            await asyncio.sleep(0.5)

        # Fallback if empty
        if not rewritten:
            print("\n" + "!" * 80)
            print("[AI REWRITER] ⚠️ WARNING: No AI rewritten output — using fallback")
            print("!" * 80)
            rewritten = []
            for sub in subtitles:
                if detected_lang == "vi":
                    replaced_text = auto_replace_it_terms(sub['text'])
                else:
                    replaced_text = sub['text']  # Keep original for EN
                
                rewritten.append({
                    "index": sub["index"],
                    "text": replaced_text,
                    "start_ms": sub["start_ms"],
                    "end_ms": sub["end_ms"]
                })

        # Final summary
        print("\n" + "=" * 80)
        print("[AI REWRITER] 🎉 REWRITING COMPLETED!")
        print(f"[AI REWRITER] Mode: {'EN→VI Translation' if detected_lang == 'en' else 'VI→EN IT Terms'}")
        print(f"[AI REWRITER] Total processed: {len(rewritten)}/{len(subtitles)} subtitles")
        print(f"[AI REWRITER] AI successful batches: {ai_success_count}")
        print(f"[AI REWRITER] Dictionary fallback: {dict_fallback_count} subtitles")
        print(f"[AI REWRITER] Success rate: {(ai_success_count/(len(subtitles)//batch_size + 1)*100):.1f}%")
        print("=" * 80 + "\n")
        
        return rewritten

    except Exception as e:
        print("\n" + "!" * 80)
        print(f"[AI REWRITER] ❌ CRITICAL ERROR: {e}")
        print(f"[AI REWRITER] Error type: {type(e).__name__}")
        import traceback
        traceback.print_exc()
        print("!" * 80)
        
        # Fallback
        print("[AI REWRITER] 🔄 Using fallback")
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
        
        print(f"[AI REWRITER] Emergency fallback completed: {len(fallback_result)} subtitles")
        return fallback_result