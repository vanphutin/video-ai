import os
from typing import List, Dict
import asyncio
import re
import json
from pathlib import Path
from utils.llm_client import get_llm_client_and_model

# Path to terms json
IT_TERMS_PATH = Path(__file__).parent.parent / "config" / "it_terms.json"

import tempfile

def load_it_terms_json() -> dict:
    if IT_TERMS_PATH.exists():
        try:
            with open(IT_TERMS_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"[AI REWRITER] Failed to read {IT_TERMS_PATH}: {e}")
    return {"topics": {}}

def save_it_terms_json_atomic(data: dict):
    IT_TERMS_PATH.parent.mkdir(parents=True, exist_ok=True)
    temp_fd, temp_path = tempfile.mkstemp(dir=str(IT_TERMS_PATH.parent), prefix="it_terms_", suffix=".tmp")
    try:
        with os.fdopen(temp_fd, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        os.replace(temp_path, str(IT_TERMS_PATH))
    except Exception as e:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception:
                pass
        print(f"[AI REWRITER] Atomic save failed: {e}")
        raise e

def load_it_terms_for_topic(topic: str) -> tuple[dict, list]:
    """Loads general terms and merges them with topic-specific terms."""
    data = load_it_terms_json()
    topics = data.get("topics", {})
    
    # Get general terms
    general = topics.get("general", {})
    general_mapping = general.get("mapping", {})
    general_preserve = general.get("preserve", [])
    
    # Get topic terms
    topic_data = topics.get(topic, {})
    topic_mapping = topic_data.get("mapping", {})
    topic_preserve = topic_data.get("preserve", [])
    
    # Merge mapping and preserve, normalizing keys to lowercase
    merged_mapping = {}
    for k, v in general_mapping.items():
        merged_mapping[k.lower().strip()] = v.strip()
    for k, v in topic_mapping.items():
        merged_mapping[k.lower().strip()] = v.strip()
        
    merged_preserve = list(set([p.lower().strip() for p in general_preserve + topic_preserve]))
    
    return merged_mapping, merged_preserve

def detect_topic(video_name: str, subtitles_text: str) -> str:
    """Detect the IT topic from video name or subtitles content."""
    combined = (video_name + " " + subtitles_text).lower()
    
    # Topic keyword rules
    rules = {
        "docker": ["docker", "compose", "container", "dockerfile"],
        "k8s": ["kubernetes", "k8s", "kubectl", "helm", "minikube", "pod"],
        "terraform": ["terraform", "tffile", "tfstate", "hcl"],
        "git": ["git ", "github", "gitlab", "commit", "branch"],
        "python": ["python", "pip ", "django", "flask", "fastapi"],
        "javascript": ["javascript", "typescript", "react", "vue ", "nodejs", "npm "]
    }
    
    for topic, keywords in rules.items():
        if any(kw in combined for kw in keywords):
            return topic
            
    return "general"

async def extract_and_save_new_topic(topic: str, sample_text: str):
    """Call AI to extract specialized IT terminology for a new topic and write atomically."""
    if topic == "general":
        return
        
    try:
        client, model, provider = get_llm_client_and_model()
    except Exception as e:
        print(f"[AI REWRITER] Failed to get LLM client for term extraction: {e}")
        return

    print(f"[AI REWRITER] New topic '{topic}' detected. Extracting terminology via {provider.upper()}...")
    
    prompt = f"""Bạn là một chuyên gia IT. Hãy phân tích đoạn văn bản phụ đề IT dưới đây và trích xuất các thuật ngữ IT chuyên ngành.
Yêu cầu:
1. Trích xuất các cụm từ tiếng Việt chuyên ngành IT thường bị dịch sai/thô và chỉ ra từ tiếng Anh chuẩn tương ứng để thay thế (để đưa vào "mapping"). Ví dụ: "thùng chứa" -> "container".
2. Trích xuất các danh từ chuyên ngành IT tiếng Anh cần giữ nguyên (để đưa vào "preserve"). Ví dụ: "docker", "compose".
3. Loại bỏ trùng lặp. Đưa tất cả về chữ thường (lowercase).

VĂN BẢN:
{sample_text}

HÃY TRẢ VỀ DẠNG JSON ĐÚNG ĐỊNH DẠNG SAU:
{{
  "mapping": {{
    "từ tiếng việt": "từ tiếng anh chuẩn"
  }},
  "preserve": [
    "từ tiếng anh"
  ]
}}
CHỈ TRẢ VỀ JSON, KHÔNG THÊM BẤT KỲ GIẢI THÍCH NÀO KHÁC.
"""
    try:
        resp = await asyncio.to_thread(
            client.chat.completions.create,
            model=model,
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=2000
        )
        content = resp.choices[0].message.content.strip()
        
        # Clean JSON markdown if present
        if content.startswith("```json"):
            content = content[7:]
        if content.endswith("```"):
            content = content[:-3]
        content = content.strip()
        
        extracted = json.loads(content)
        mapping = extracted.get("mapping", {})
        preserve = extracted.get("preserve", [])
        
        # Normalize to lowercase and strip whitespaces
        normalized_mapping = {}
        for k, v in mapping.items():
            normalized_mapping[k.lower().strip()] = v.lower().strip()
            
        normalized_preserve = list(set([p.lower().strip() for p in preserve]))
        
        # Atomically update it_terms.json
        data = load_it_terms_json()
        if "topics" not in data:
            data["topics"] = {}
            
        data["topics"][topic] = {
            "mapping": normalized_mapping,
            "preserve": normalized_preserve
        }
        
        save_it_terms_json_atomic(data)
        print(f"[AI REWRITER] SUCCESS: Saved {len(normalized_mapping)} mappings and {len(normalized_preserve)} preserve terms for topic '{topic}'.")
    except Exception as e:
        print(f"[AI REWRITER] Failed to extract terms for new topic '{topic}': {e}")

def auto_replace_it_terms(text: str, mapping: dict = None) -> str:
    """Automatically replace Vietnamese IT terms with English"""
    result = text
    
    target_mapping = mapping
    if target_mapping is None:
        # Load general mappings as fallback
        data = load_it_terms_json()
        target_mapping = data.get("topics", {}).get("general", {}).get("mapping", {})
        
    if not target_mapping:
        return result
        
    # Sort by length (longest first) to avoid partial replacements
    sorted_terms = sorted(target_mapping.items(), key=lambda x: len(x[0]), reverse=True)
    
    for viet_term, eng_term in sorted_terms:
        # Case-insensitive replacement
        pattern = re.compile(re.escape(viet_term), re.IGNORECASE)
        result = pattern.sub(eng_term, result)
    
    return result


def get_all_preserve_terms() -> list:
    """Helper to return all preserve terms across all topics (for learning AI, etc.)"""
    data = load_it_terms_json()
    topics = data.get("topics", {})
    all_preserve = []
    for topic_data in topics.values():
        all_preserve.extend(topic_data.get("preserve", []))
    return list(set([p.lower().strip() for p in all_preserve]))


def get_cached_translations(texts: List[str], lang_pair: str) -> Dict[str, str]:
    """Retrieve cached translations for a list of texts from the database"""
    import hashlib
    from core.database import get_db_connection
    
    if not texts:
        return {}
        
    # Build hash map to map hashes back to original texts
    hash_to_text = {}
    for text in texts:
        h = hashlib.md5(text.strip().lower().encode("utf-8")).hexdigest()
        hash_to_text[h] = text
        
    hashes = list(hash_to_text.keys())
    
    cached = {}
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            # SQLite supports up to 999 parameters. We batch queries by 500 items.
            hash_batches = [hashes[i:i + 500] for i in range(0, len(hashes), 500)]
            for hash_batch in hash_batches:
                placeholders = ",".join(["?"] * len(hash_batch))
                cursor.execute(f"""
                    SELECT src_hash, translated_text FROM translation_cache
                    WHERE lang_pair = ? AND src_hash IN ({placeholders})
                """, [lang_pair] + hash_batch)
                
                for row in cursor.fetchall():
                    src_hash = row["src_hash"]
                    translated_text = row["translated_text"]
                    orig_text = hash_to_text.get(src_hash)
                    if orig_text:
                        cached[orig_text] = translated_text
    except Exception as e:
        print(f"[AI REWRITER] Failed to query translation cache: {e}")
        
    return cached


def save_translations_to_cache(translations: Dict[str, str], lang_pair: str):
    """Save translations to the database cache"""
    import hashlib
    from core.database import get_db_connection
    
    if not translations:
        return
        
    try:
        with get_db_connection() as conn:
            cursor = conn.cursor()
            for src_text, trans_text in translations.items():
                src_hash = hashlib.md5(src_text.strip().lower().encode("utf-8")).hexdigest()
                cursor.execute("""
                    INSERT OR REPLACE INTO translation_cache (src_hash, lang_pair, src_text, translated_text)
                    VALUES (?, ?, ?, ?)
                """, (src_hash, lang_pair, src_text, trans_text))
            conn.commit()
    except Exception as e:
        print(f"[AI REWRITER] Failed to save translations to cache: {e}")


async def rewrite_subtitles(subtitles: List[Dict], pm, job_id: str) -> List[Dict]:
    """Rewrite subtitles using dynamic LLM (OpenAI or Groq) - handles both VI->EN terms and EN->VI translation"""
    
    # Detect topic dynamically from video metadata or subtitles
    video_filename = ""
    try:
        from repositories.job_repository import JobRepository
        from config.constants import TEMP_DIR
        job_repository = JobRepository(TEMP_DIR)
        metadata = job_repository.load_metadata(job_id)
        if metadata:
            video_filename = metadata.video_filename or ""
    except Exception as e:
        print(f"[AI REWRITER] Failed to load job metadata for topic detection: {e}")

    sample_sub_text = " ".join([sub['text'] for sub in subtitles[:20]])
    topic = detect_topic(video_filename, sample_sub_text)
    
    # If new topic (not in config), dynamically extract terms
    data = load_it_terms_json()
    topics = data.get("topics", {})
    if topic != "general" and topic not in topics:
        await extract_and_save_new_topic(topic, sample_sub_text)
        
    topic_mapping, topic_preserve = load_it_terms_for_topic(topic)
    
    client, model, provider = get_llm_client_and_model()
    
    print("=" * 80)
    print(f"[AI REWRITER] Starting AI rewriting process using {provider.upper()}...")
    print(f"[AI REWRITER] Topic detected: {topic.upper()}")
    print(f"[AI REWRITER] Loaded {len(topic_mapping)} mappings and {len(topic_preserve)} preserve terms.")
    print(f"[AI REWRITER] Total subtitles to process: {len(subtitles)}")
    
    # Detect language from first few subtitles
    from services.tts_engine import detect_language
    sample_text = " ".join([sub['text'] for sub in subtitles[:5]])
    detected_lang = detect_language(sample_text)
    print(f"[AI REWRITER] Detected language: {detected_lang.upper()}")
    print(f"[AI REWRITER] {provider.upper()} Model: {model}")
    print("=" * 80)

    try:
        lang_pair = f"{detected_lang}:vi"
        texts = [sub["text"] for sub in subtitles]
        cached_map = get_cached_translations(texts, lang_pair)
        
        cached_subtitles = []
        uncached_subtitles = []
        
        for sub in subtitles:
            original_text = sub["text"]
            if original_text in cached_map:
                cached_subtitles.append({
                    "index": sub["index"],
                    "text": cached_map[original_text],
                    "start_ms": sub["start_ms"],
                    "end_ms": sub["end_ms"]
                })
            else:
                uncached_subtitles.append(sub)
                
        if not uncached_subtitles:
            print("[AI REWRITER] 100% of subtitles found in cache. Bypassing LLM rewrite entirely.")
            await pm.update(job_id, 40, "Tái sử dụng bản dịch từ bộ đệm hoàn toàn.")
            cached_subtitles.sort(key=lambda x: x["index"])
            return cached_subtitles
            
        print(f"[AI REWRITER] Cache hit: {len(cached_subtitles)}/{len(subtitles)} subtitles. Translating {len(uncached_subtitles)} remaining subtitles.")
        
        batch_size = 60
        batches = [uncached_subtitles[i:i + batch_size] for i in range(0, len(uncached_subtitles), batch_size)]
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
                it_terms_list = ", ".join(topic_preserve)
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
                                replaced_text = auto_replace_it_terms(sub['text'], topic_mapping)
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
            
            new_translations = {}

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
                            # Luôn áp dụng hậu xử lý bằng từ điển để ép toàn bộ các thuật ngữ IT tiếng Việt lỡ bị dịch sai quay lại tiếng Anh
                            final_text = auto_replace_it_terms(cleaned_text, topic_mapping)
                            
                            batch_rewritten.append({
                                "index": idx,
                                "text": final_text,
                                "start_ms": original["start_ms"],
                                "end_ms": original["end_ms"]
                            })
                            parsed_count += 1
                            new_translations[original["text"]] = final_text
                                
                    except Exception as e:
                        print(f"[WARNING] Parse error batch {batch_idx} on line '{line}': {e}")
                        continue
            
            # Save newly translated batch to cache immediately
            if parsed_count > 0 and new_translations:
                save_translations_to_cache(new_translations, lang_pair)
            
            # If parsing failed completely, fallback
            if parsed_count == 0:
                print(f"[AI REWRITER] ⚠️ Batch {batch_idx} parsing failed completely. Using fallback.")
                batch_rewritten = []
                for sub in batch:
                    if detected_lang == "vi":
                        replaced_text = auto_replace_it_terms(sub['text'], topic_mapping)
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
            
        # Merge with cached translations
        rewritten.extend(cached_subtitles)
        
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