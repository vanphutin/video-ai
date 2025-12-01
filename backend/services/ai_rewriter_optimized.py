# services/ai_rewriter_optimized.py

import os
from groq import Groq
from typing import List, Dict
import asyncio
import re
import json
from pathlib import Path

groq_client = Groq(api_key=os.getenv("GROQ_API_KEY"))

# ... (giữ nguyên IT_TERMS_MAPPING, IT_TERMS_TO_PRESERVE, detect_language, auto_replace_it_terms)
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


async def rewrite_subtitles_optimized(subtitles: List[Dict], pm, job_id: str) -> List[Dict]:
    """
    🔥 OPTIMIZED VERSION - Giảm từ 10+ calls xuống chỉ 1-2 calls
    
    Thay đổi:
    - Batch size tăng từ 10 → 50-100 subtitles
    - Xử lý toàn bộ trong 1-2 lần call thay vì 10+ lần
    - Cache kết quả vào file để tránh reprocess
    """
    
    print("=" * 80)
    print("[AI REWRITER OPTIMIZED] Starting...")
    print(f"[AI REWRITER OPTIMIZED] Total subtitles: {len(subtitles)}")
    
    # 🔥 CACHE: Kiểm tra xem đã rewrite chưa
    job_dir = Path("temp") / job_id
    cache_file = job_dir / "rewritten_cache.json"
    
    if cache_file.exists():
        print("[AI REWRITER OPTIMIZED] ♻️ Using cached rewritten subtitles!")
        with open(cache_file, "r", encoding="utf-8") as f:
            cached = json.load(f)
            print(f"[AI REWRITER OPTIMIZED] Loaded {len(cached)} cached subtitles")
            return cached
    
    # Detect language
    sample_text = " ".join([sub['text'] for sub in subtitles[:5]])
    detected_lang = detect_language(sample_text)
    print(f"[AI REWRITER OPTIMIZED] Detected language: {detected_lang.upper()}")
    
    try:
        # 🔥 STRATEGY 1: Chia thành 1-2 chunks lớn thay vì nhiều batch nhỏ
        max_subtitles_per_call = 80  # Tăng từ 10 lên 80
        chunks = []
        
        for i in range(0, len(subtitles), max_subtitles_per_call):
            chunks.append(subtitles[i:i + max_subtitles_per_call])
        
        print(f"[AI REWRITER OPTIMIZED] Processing in {len(chunks)} large chunks (vs {len(subtitles)//10} small batches before)")
        
        rewritten = []
        
        for chunk_idx, chunk in enumerate(chunks):
            print(f"\n[AI REWRITER OPTIMIZED] 🔄 Processing chunk {chunk_idx + 1}/{len(chunks)} ({len(chunk)} subtitles)")
            
            # Build input
            input_text = "\n".join([
                f"{sub['index']}. {sub['text']}"
                for sub in chunk
            ])
            
            # Create prompt (giữ nguyên logic prompt từ version cũ)
            if detected_lang == "en":
                it_terms_list = ", ".join(IT_TERMS_TO_PRESERVE[:50])
                prompt = f"""Bạn là chuyên gia DỊCH SUBTITLE từ TIẾNG ANH sang TIẾNG VIỆT cho nội dung CÔNG NGHỆ IT.

⚠️ QUY TẮC QUAN TRỌNG NHẤT:
- DỊCH toàn bộ câu từ tiếng Anh sang tiếng Việt TỰ NHIÊN
- GIỮ NGUYÊN 100% thuật ngữ IT bằng tiếng Anh (KHÔNG dịch sang tiếng Việt)
- KHÔNG thêm giải thích, KHÔNG thêm thông tin
- Dịch theo phong cách giảng dạy, dễ hiểu, thân thiện

🔑 THUẬT NGỮ IT PHẢI GIỮ NGUYÊN (KHÔNG DỊCH):
{it_terms_list}

🎯 FORMAT OUTPUT:
- Mỗi dòng: "index. text"
- Giữ nguyên số index
- CHỈ trả về kết quả, KHÔNG giải thích

INPUT:
{input_text}

OUTPUT:"""
            else:
                # Vietnamese → English IT terms
                it_terms_examples = "\n".join([
                    f"- \"{viet}\" → \"{eng}\""
                    for viet, eng in list(IT_TERMS_MAPPING.items())[:30]
                ])
                
                prompt = f"""Bạn là chuyên gia CHUẨN HÓA SUBTITLE cho nội dung CÔNG NGHỆ IT.

⚠️ QUY TẮC QUAN TRỌNG NHẤT:
- Mọi thuật ngữ IT trong tiếng Việt PHẢI được chuyển sang tiếng Anh
- GIỮ NGUYÊN cấu trúc câu tiếng Việt, CHỈ thay thế thuật ngữ IT
- KHÔNG dịch toàn bộ câu sang tiếng Anh

📋 DANH SÁCH THUẬT NGỮ IT PHẢI CHUYỂN ĐỔI:
{it_terms_examples}

🎯 FORMAT OUTPUT:
- Mỗi dòng: "index. text"
- Giữ nguyên số index
- CHỈ trả về kết quả, KHÔNG giải thích

INPUT:
{input_text}

OUTPUT:"""
            
            # 🔥 RETRY với exponential backoff
            max_retries = 3
            response_text = None
            
            for attempt in range(max_retries):
                try:
                    print(f"[AI REWRITER OPTIMIZED] 🤖 Calling Groq API (attempt {attempt+1}/{max_retries})...")
                    
                    resp = await asyncio.to_thread(
                        groq_client.chat.completions.create,
                        model="llama-3.3-70b-versatile",
                        messages=[{"role": "user", "content": prompt}],
                        temperature=0.2,
                        max_tokens=4000  # Tăng từ 2000 → 4000 để xử lý chunk lớn
                    )
                    
                    response_text = resp.choices[0].message.content
                    print(f"[AI REWRITER OPTIMIZED] ✅ API call successful!")
                    break
                    
                except Exception as e:
                    print(f"[AI REWRITER OPTIMIZED] ❌ Attempt {attempt+1} failed: {e}")
                    
                    if attempt < max_retries - 1:
                        wait_time = 2 ** attempt  # Exponential backoff: 1s, 2s, 4s
                        print(f"[AI REWRITER OPTIMIZED] Retrying in {wait_time}s...")
                        await asyncio.sleep(wait_time)
                    else:
                        print("[AI REWRITER OPTIMIZED] ⚠️ All retries failed - using dictionary fallback")
                        response_text = None
            
            # Parse response
            if response_text:
                lines = response_text.strip().split("\n")
                
                for line in lines:
                    line = line.strip()
                    if not line or line.startswith("#") or line.startswith("-"):
                        continue
                    
                    if ". " in line:
                        try:
                            idx_str, text = line.split(". ", 1)
                            idx = int(idx_str.strip())
                            original = next((s for s in chunk if s["index"] == idx), None)
                            
                            if original:
                                cleaned_text = text.strip()
                                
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
                        except:
                            continue
            else:
                # Fallback: dictionary-based replacement
                for sub in chunk:
                    if detected_lang == "vi":
                        replaced_text = auto_replace_it_terms(sub['text'])
                    else:
                        replaced_text = sub['text']
                    
                    rewritten.append({
                        "index": sub["index"],
                        "text": replaced_text,
                        "start_ms": sub["start_ms"],
                        "end_ms": sub["end_ms"]
                    })
            
            # Update progress
            progress = 20 + int((chunk_idx + 1) / len(chunks) * 20)
            await pm.update(job_id, progress, f"AI: {len(rewritten)}/{len(subtitles)}")
        
        # Fallback if empty
        if not rewritten:
            print("[AI REWRITER OPTIMIZED] ⚠️ Using full fallback")
            rewritten = []
            for sub in subtitles:
                if detected_lang == "vi":
                    replaced_text = auto_replace_it_terms(sub['text'])
                else:
                    replaced_text = sub['text']
                
                rewritten.append({
                    "index": sub["index"],
                    "text": replaced_text,
                    "start_ms": sub["start_ms"],
                    "end_ms": sub["end_ms"]
                })
        
        # 🔥 SAVE CACHE
        with open(cache_file, "w", encoding="utf-8") as f:
            json.dump(rewritten, f, ensure_ascii=False, indent=2)
        print(f"[AI REWRITER OPTIMIZED] 💾 Cached to {cache_file}")
        
        print("\n" + "=" * 80)
        print(f"[AI REWRITER OPTIMIZED] 🎉 COMPLETED!")
        print(f"[AI REWRITER OPTIMIZED] API calls made: {len(chunks)} (vs {len(subtitles)//10} before)")
        print(f"[AI REWRITER OPTIMIZED] Reduction: {((1 - len(chunks)/(len(subtitles)//10)) * 100):.0f}% fewer calls")
        print("=" * 80 + "\n")
        
        return rewritten
    
    except Exception as e:
        print(f"[AI REWRITER OPTIMIZED] ❌ CRITICAL ERROR: {e}")
        import traceback
        traceback.print_exc()
        
        # Emergency fallback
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