import os
from typing import Any, List, Dict
import asyncio
import re
import json
from pathlib import Path
from utils.llm_client import get_llm_client_and_model
from services.it_term_discovery import GLOSSARY_VERSION, compute_terms_hash, discover_it_terms
from utils.decorators import retry_with_backoff

# Path to terms json
IT_TERMS_PATH = Path(__file__).parent.parent / "config" / "it_terms.json"
DEFAULT_PRESERVE_TERMS = {
    "AI",
    "API",
    "AMI",
    "AMI ID",
    "AWS",
    "Azure",
    "Docker",
    "Dockerfile",
    "EBS",
    "EC2",
    "EKS",
    "GCP",
    "IAM",
    "JSON",
    "Kubernetes",
    "S3",
    "Terraform",
    "VPC",
    "YAML",
    "backend",
    "block",
    "bucket",
    "cluster",
    "container",
    "context",
    "deployment",
    "endpoint",
    "image",
    "ingress",
    "instance",
    "module",
    "node",
    "pod",
    "provider",
    "registry",
    "repository",
    "resource",
    "service",
    "state",
    "subnet",
    "variable",
    "volume",
}
DEFAULT_TERM_MAPPING = {
    "h\u00ecnh \u1ea3nh": "image",
    "h\u00ecnh \u1ea3nh docker": "docker image",
    "v\u00f9ng ch\u1ee9a": "container",
    "th\u00f9ng ch\u1ee9a": "container",
    "b\u1ed9 ch\u1ee9a": "container",
    "nh\u00e0 cung c\u1ea5p": "provider",
    "kh\u1ed1i": "block",
    "m\u00e3 \u0111\u1ecbnh danh AMI": "AMI ID",
    "m\u00e3 AMI": "AMI ID",
    "m\u00e1y \u1ea3o": "instance",
    "nh\u00f3m b\u1ea3o m\u1eadt": "security group",
    "m\u1ea1ng con": "subnet",
    "c\u00e2n b\u1eb1ng t\u1ea3i": "load balancer",
    "kho l\u01b0u tr\u1eef": "repository",
    "s\u1ed5 \u0111\u0103ng k\u00fd": "registry",
}

PROMPT_VERSION = "en_vi_it_terms_v3"
TRANSLATION_BATCH_SIZE = 30
TRANSLATION_PREVIEW_LIMIT = 5
MAX_TRANSLATION_LENGTH_RATIO = 1.8
SHORT_ENGLISH_TRANSLATION_FIXES = {
    "ok": "Rồi.",
    "okay": "Rồi.",
    "okay.": "Rồi.",
    "alright": "Được rồi.",
    "all right": "Được rồi.",
    "yes": "Đúng rồi.",
    "yes.": "Đúng rồi.",
    "no": "Không.",
    "no.": "Không.",
    "thanks": "Cảm ơn.",
    "thank you": "Cảm ơn.",
    "welcome back": "Chào mừng bạn quay lại.",
    "bye": "Tạm biệt.",
    "bye bye": "Tạm biệt.",
    "goodbye": "Tạm biệt.",
}


def _is_rate_limit_error(exc: Exception) -> bool:
    message = str(exc).lower()
    return (
        "429" in message
        or "rate limit" in message
        or "rate_limit_exceeded" in message
    )


def _is_provider_access_error(exc: Exception) -> bool:
    """Detect errors that retrying with the same provider cannot resolve."""
    message = str(exc).lower()
    return any(marker in message for marker in (
        "permissiondenied",
        "permission denied",
        "request was blocked",
        "your request was blocked",
        "unauthorized",
        "deploymentnotfound",
        "error code: 401",
        "error code: 403",
        "error code: 404",
    ))

import tempfile

SHORT_ENGLISH_TRANSLATION_FIXES.update({
    "ok": "Rồi.",
    "okay": "Rồi.",
    "okay.": "Rồi.",
    "alright": "Được rồi.",
    "all right": "Được rồi.",
    "yes": "Đúng rồi.",
    "yes.": "Đúng rồi.",
    "no": "Không.",
    "no.": "Không.",
    "thanks": "Cảm ơn.",
    "thank you": "Cảm ơn.",
    "welcome back": "Chào mừng bạn quay lại.",
    "bye": "Tạm biệt.",
    "bye bye": "Tạm biệt.",
    "goodbye": "Tạm biệt.",
})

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

    for k, v in data.get("bad_translation_mapping", {}).items():
        merged_mapping[k.lower().strip()] = str(v).strip()
        
    merged_preserve = list(set([
        p.lower().strip()
        for p in general_preserve + topic_preserve + data.get("base_preserve_terms", [])
    ]))
    
    return merged_mapping, merged_preserve

def detect_topic(video_name: str, subtitles_text: str) -> str:
    """Detect the IT topic from video name or subtitles content."""
    combined = (video_name + " " + subtitles_text).lower()
    
    # Topic keyword rules
    rules = {
        "docker": ["docker", "compose", "container", "dockerfile"],
        "k8s": ["kubernetes", "k8s", "kubectl", "helm", "minikube", "pod", "pods"],
        "nestjs": ["nestjs", "nest js", "nest.js", "controller", "decorator", "dependency injection"],
        "terraform": ["terraform", "tffile", "tfstate", "hcl"],
        "git": ["git ", "github", "gitlab", "commit", "branch"],
        "python": ["python", "pip ", "django", "flask", "fastapi"],
        "javascript": ["javascript", "typescript", "react", "vue ", "nodejs", "node.js", "npm "]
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
    
    target_mapping = dict(DEFAULT_TERM_MAPPING)
    if mapping:
        target_mapping.update(mapping)
    elif mapping is None:
        # Load general mappings as fallback
        data = load_it_terms_json()
        target_mapping.update(data.get("topics", {}).get("general", {}).get("mapping", {}))
        
    if not target_mapping:
        return result
        
    # Sort by length (longest first) to avoid partial replacements
    sorted_terms = sorted(target_mapping.items(), key=lambda x: len(x[0]), reverse=True)
    
    for viet_term, eng_term in sorted_terms:
        # Case-insensitive replacement
        pattern = re.compile(re.escape(viet_term), re.IGNORECASE)
        result = pattern.sub(eng_term, result)
    
    return result


def build_preserve_terms(mapping: dict, preserve_terms: list) -> list[str]:
    """Build the IT term list that must survive EN->VI translation unchanged."""
    terms = set(DEFAULT_PRESERVE_TERMS)
    terms.update(str(term).strip() for term in preserve_terms if str(term).strip())
    terms.update(str(term).strip() for term in mapping.values() if str(term).strip())

    # Keep longest first so "AMI ID" is protected before "AMI".
    return sorted(terms, key=len, reverse=True)


def protect_it_terms(text: str, preserve_terms: list[str], placeholder_map: dict[str, str], term_to_placeholder: dict[str, str]) -> str:
    """Replace preserved IT terms with placeholders before sending text to the LLM."""
    protected = text
    for term in preserve_terms:
        if not term:
            continue

        pattern = re.compile(rf"(?<![A-Za-z0-9_]){re.escape(term)}(?![A-Za-z0-9_])", re.IGNORECASE)

        def replace(match):
            matched = match.group(0)
            key = matched.lower()
            placeholder = term_to_placeholder.get(key)
            if not placeholder:
                placeholder = f"__IT_TERM_{len(term_to_placeholder) + 1:03d}__"
                term_to_placeholder[key] = placeholder
                placeholder_map[placeholder] = matched
            return placeholder

        protected = pattern.sub(replace, protected)
    return protected


def restore_it_terms(text: str, placeholder_map: dict[str, str]) -> str:
    """Restore IT placeholders after LLM translation."""
    restored = text
    for placeholder, term in sorted(placeholder_map.items(), key=lambda item: len(item[0]), reverse=True):
        restored = restored.replace(placeholder, term)
    return restored


def find_terms_in_text(text: str, preserve_terms: list[str]) -> list[str]:
    """Return the dynamic IT terms that are present in a source subtitle line."""
    found = []
    for term in preserve_terms:
        if not term:
            continue
        pattern = re.compile(rf"(?<![A-Za-z0-9_]){re.escape(term)}(?![A-Za-z0-9_])", re.IGNORECASE)
        match = pattern.search(text or "")
        if match:
            found.append(match.group(0))
    return sorted(set(found), key=len, reverse=True)


def validate_preserved_terms(source_text: str, translated_text: str, preserve_terms: list[str]) -> str | None:
    """Make sure technical terms detected in the source are still present after translation."""
    required_terms = find_terms_in_text(source_text, preserve_terms)
    if not required_terms:
        return None

    output_lower = (translated_text or "").lower()
    missing = []
    for term in required_terms:
        term_lower = term.lower()
        plural_fallback = term_lower[:-1] if term_lower.endswith("s") else None
        if term_lower in output_lower:
            continue
        if plural_fallback and plural_fallback in output_lower:
            continue

        # Check word-by-word matching for multi-word terms (e.g. 'microservice' vs 'microservices')
        words = [w for w in re.findall(r"\w+", term_lower) if len(w) > 2]
        if words:
            all_words_present = True
            for w in words:
                pattern = rf"\b{re.escape(w)}s?\b" if not w.endswith("s") else rf"\b{re.escape(w[:-1])}s?\b"
                if not re.search(pattern, output_lower):
                    all_words_present = False
                    break
            if all_words_present:
                continue

        missing.append(term)

    if missing:
        return f"missing preserved IT terms: {missing[:5]}"
    return None


def restore_missing_preserved_terms(
    source_text: str,
    translated_text: str,
    preserve_terms: list[str],
) -> str:
    """Keep a usable Vietnamese line when the LLM accidentally drops an IT term.

    Placeholders normally preserve terms in-place. Some providers occasionally
    omit a placeholder altogether; appending only the missing source terms is a
    safer deterministic repair than rejecting the line and falling back to the
    original English subtitle.
    """
    required_terms = find_terms_in_text(source_text, preserve_terms)
    if not required_terms:
        return translated_text

    missing_terms = []
    for term in required_terms:
        if validate_preserved_terms(term, translated_text, [term]):
            missing_terms.append(term)

    if not missing_terms:
        return translated_text

    suffix = ", ".join(missing_terms)
    base = (translated_text or "").rstrip(" .,!?:;")
    return f"{base} ({suffix})" if base else suffix


def parse_indexed_translation_line(line: str) -> tuple[int, str] | None:
    """Parse common LLM output formats like `1. text`, `1.text`, or `1) text`."""
    match = re.match(r"^\s*(\d+)\s*[\.\)]\s*(.+?)\s*$", line)
    if not match:
        return None
    return int(match.group(1)), match.group(2).strip()


def normalize_short_translation(text: str) -> str:
    """Convert short English discourse markers that are safe but bad for VI TTS validation."""
    normalized_key = re.sub(r"\s+", " ", text.strip().lower())
    normalized_key = normalized_key.strip('"\'` ')
    return SHORT_ENGLISH_TRANSLATION_FIXES.get(normalized_key, text)


def validate_translated_line(
    source_text: str,
    translated_text: str,
    source_lang: str,
    detect_language_fn,
) -> str | None:
    """Return a validation error string, or None when the line is safe for TTS."""
    source_text = (source_text or "").strip()
    translated_text = (translated_text or "").strip()

    if not translated_text:
        return "empty translation"

    max_len = max(120, int(len(source_text) * MAX_TRANSLATION_LENGTH_RATIO) + 40)
    if len(translated_text) > max_len:
        return f"translation too long ({len(translated_text)} > {max_len})"

    if source_lang == "en" and detect_language_fn(translated_text) != "vi":
        # Check if the line is a purely technical phrase or is kept as-is from the source.
        # We allow it to bypass the Vietnamese language check if it only contains words from the source
        # and does not contain common English conversational/grammatical words.
        english_stop_words = {
            "we", "our", "the", "and", "to", "in", "is", "of", "for", "on", "with", "a", "an",
            "this", "that", "it", "you", "we're", "let's", "now", "go", "put", "together", "here",
            "so", "then", "will", "have", "do", "can", "be", "about", "there", "what", "how",
            "why", "who", "where", "when", "which", "them", "us", "they", "he", "she", "his", "her",
            "my", "your", "their", "are", "was", "were", "been", "has", "had", "would", "should", "could",
            "ok", "okay", "yes", "no"
        }
        
        src_words = set(re.findall(r"[a-zA-Z]+", source_text.lower()))
        trans_words = set(re.findall(r"[a-zA-Z]+", translated_text.lower()))
        
        # If the translated words are a subset of the source words, and they contain no stop words,
        # it is a purely technical/preserved block (like "Type ORM", "Entity", "Repository user").
        if trans_words.issubset(src_words) and not (trans_words & english_stop_words):
            return None

        return "translation does not look Vietnamese"

    return None


def build_translation_metadata(
    *,
    provider: str,
    model: str,
    source_lang: str,
    topic: str,
    glossary: Dict[str, Any] | None = None,
    validation_warnings: List[str] | None = None,
    cache_hits: int,
    translated_count: int,
    ai_success_batches: int,
    fallback_count: int,
    validated: bool,
) -> Dict[str, Any]:
    glossary = glossary or {}
    return {
        "provider": provider,
        "model": model,
        "prompt_version": PROMPT_VERSION,
        "glossary_version": glossary.get("glossary_version", GLOSSARY_VERSION),
        "source_hash": glossary.get("source_hash"),
        "terms_hash": glossary.get("terms_hash"),
        "source_lang": source_lang,
        "target_lang": "vi",
        "topic": topic,
        "detected_topic": topic,
        "detected_terms": glossary.get("detected_terms", []),
        "preserved_terms": glossary.get("preserved_terms", []),
        "context_rules_applied": glossary.get("context_rules", {}),
        "validation_warnings": validation_warnings or [],
        "validated": validated,
        "cache_hits": cache_hits,
        "translated_count": translated_count,
        "ai_success_batches": ai_success_batches,
        "fallback_count": fallback_count,
    }


def save_translation_preview(job_id: str, source_subtitles: List[Dict], translated_subtitles: List[Dict], metadata: Dict[str, Any]):
    """Save a small source/output preview so users can inspect translation before costly TTS."""
    try:
        from config.constants import TEMP_DIR

        translated_by_index = {sub.get("index"): sub for sub in translated_subtitles}
        preview = []
        for source in source_subtitles[:TRANSLATION_PREVIEW_LIMIT]:
            translated = translated_by_index.get(source.get("index"), {})
            preview.append({
                "index": source.get("index"),
                "source": source.get("text", ""),
                "output": translated.get("text", ""),
            })

        job_dir = TEMP_DIR / job_id
        job_dir.mkdir(exist_ok=True)
        preview_path = job_dir / "translation_preview.json"
        with open(preview_path, "w", encoding="utf-8") as f:
            json.dump({
                "metadata": metadata,
                "detected_terms": metadata.get("detected_terms", []),
                "preserved_terms": metadata.get("preserved_terms", []),
                "validation_warnings": metadata.get("validation_warnings", []),
                "preview": preview,
            }, f, ensure_ascii=False, indent=2)
        print(f"[AI REWRITER] Saved translation preview to {preview_path}")
    except Exception as e:
        print(f"[AI REWRITER] Failed to save translation preview: {e}")


def get_all_preserve_terms() -> list:
    """Helper to return all preserve terms across all topics (for learning AI, etc.)"""
    data = load_it_terms_json()
    topics = data.get("topics", {})
    all_preserve = list(data.get("base_preserve_terms", []))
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

            # Evict old translations if table size exceeds 50,000 (LRU Cache Eviction policy)
            cursor.execute("SELECT COUNT(*) FROM translation_cache")
            count = cursor.fetchone()[0]
            if count > 50000:
                excess = count - 50000
                cursor.execute("""
                    DELETE FROM translation_cache 
                    WHERE (src_hash, lang_pair) IN (
                        SELECT src_hash, lang_pair FROM translation_cache 
                        ORDER BY created_at ASC 
                        LIMIT ?
                    )
                """, (excess,))
                conn.commit()
    except Exception as e:
        print(f"[AI REWRITER] Failed to save translations to cache: {e}")


def build_subtitle_translation_prompt(
    *,
    detected_lang: str,
    input_text: str,
    preserve_terms: list[str],
    glossary: Dict[str, Any],
) -> str:
    terms_preview = ", ".join(preserve_terms[:250])
    context_rules = json.dumps(glossary.get("context_rules", {}), ensure_ascii=False)
    if detected_lang == "en":
        return f"""Bạn là giảng viên IT người Việt, đang dịch phụ đề bài giảng kỹ thuật từ tiếng Anh sang tiếng Việt nói tự nhiên.

Mục tiêu:
- Dịch phần ngôn ngữ thông thường sang tiếng Việt rõ, ngắn, dễ nghe.
- Giữ nguyên toàn bộ thuật ngữ IT, code token, command, file name, package, framework, cloud service, acronym và product name bằng tiếng Anh.
- Giữ nguyên 100% placeholder dạng __IT_TERM_001__. Không sửa, không dịch, không thêm dấu cách.
- Không thêm giải thích, không thêm kiến thức ngoài subtitle.
- Giữ nguyên số index của từng dòng.

Chính sách thuật ngữ:
- Nếu không chắc một từ/cụm có phải thuật ngữ IT hay không, hãy giữ nguyên tiếng Anh.
- Các thuật ngữ đã phát hiện trong bài học phải được giữ nguyên: {terms_preview}
- Quy tắc ngữ cảnh: {context_rules}
- Ví dụ: giữ nguyên các dạng như API, server.ts, npm install, Dockerfile, Kubernetes, deployment, container, controller, provider, module.

Phong cách:
- Tiếng Việt tự nhiên như lời giảng.
- Câu ngắn, rõ, không văn viết học thuật.
- Tránh các cụm cứng như "tiến hành", "thực hiện một cách", "vận hành trên máy chủ phụ trợ".

Độ dài:
- Không dài hơn bản gốc quá nhiều.
- Nếu câu dài thì dùng dấu phẩy để ngắt nhịp tự nhiên.

Format output:
- Mỗi dòng đúng dạng: index. nội dung đã dịch
- Chỉ trả về kết quả, không markdown.

INPUT:
{input_text}

OUTPUT:
"""

    return f"""Bạn là giảng viên IT người Việt. Nhiệm vụ của bạn là chuẩn hóa phụ đề tiếng Việt kỹ thuật.

Mục tiêu:
- Giữ câu tiếng Việt tự nhiên.
- Chỉ sửa những thuật ngữ IT bị dịch thô/sai về thuật ngữ tiếng Anh chuẩn.
- Không dịch các thuật ngữ IT tiếng Anh đang đúng sang tiếng Việt.
- Giữ nguyên số index của từng dòng.

Thuật ngữ cần giữ nguyên hoặc ưu tiên khôi phục: {terms_preview}
Quy tắc ngữ cảnh: {context_rules}

Format output:
- Mỗi dòng đúng dạng: index. nội dung
- Chỉ trả về kết quả, không markdown.

INPUT:
{input_text}

OUTPUT:
"""


@retry_with_backoff(retries=3, backoff_in_seconds=1)
async def rewrite_subtitles(subtitles: List[Dict], pm, job_id: str) -> tuple[List[Dict], Dict[str, Any]]:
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
        
    # Check for custom preserved terms in database job record
    custom_preserved_terms = None
    try:
        from core.database import get_db_connection
        import json
        with get_db_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT request_params FROM jobs WHERE id = ?", (job_id,))
            row = cursor.fetchone()
            if row and row["request_params"]:
                params_dict = json.loads(row["request_params"])
                custom_preserved_terms = params_dict.get("custom_preserved_terms")
    except Exception as e:
        print(f"[AI REWRITER] Failed to check for custom preserved terms: {e}")

    topic_mapping, topic_preserve = load_it_terms_for_topic(topic)
    
    if isinstance(custom_preserved_terms, list):
        print(f"[AI REWRITER] Using custom user preserved terms: {custom_preserved_terms}")
        preserve_terms = build_preserve_terms(topic_mapping, [
            *topic_preserve,
            *custom_preserved_terms,
        ])
        
        from services.it_term_discovery import detect_terms_local
        local_glossary = detect_terms_local(video_filename, subtitles)
        source_hash = local_glossary.get("source_hash", "")
        
        glossary = {
            "glossary_version": "custom",
            "source_hash": source_hash,
            "terms_hash": compute_terms_hash(preserve_terms),
            "detected_terms": preserve_terms,
            "preserved_terms": preserve_terms,
            "bad_translation_mapping": topic_mapping,
            "context_rules": {},
            "ai_terms_used": False
        }
    else:
        if pm and job_id:
            await pm.update(job_id, 22, "Đang phân tích thuật ngữ IT bằng AI...")
        glossary = await discover_it_terms(video_filename, subtitles, topic)
        topic_mapping.update(glossary.get("bad_translation_mapping", {}))
        preserve_terms = build_preserve_terms(topic_mapping, [
            *topic_preserve,
            *glossary.get("preserved_terms", []),
        ])
        glossary["preserved_terms"] = preserve_terms
        glossary["detected_terms"] = preserve_terms
        glossary["terms_hash"] = compute_terms_hash(preserve_terms)
    
    client, model, provider = get_llm_client_and_model()
    
    print("=" * 80)
    print(f"[AI REWRITER] Starting AI rewriting process using {provider.upper()}...")
    print(f"[AI REWRITER] Topic detected: {topic.upper()}")
    print(f"[AI REWRITER] Loaded {len(topic_mapping)} mappings and {len(preserve_terms)} preserve terms.")
    print(f"[AI REWRITER] Glossary version: {glossary.get('glossary_version')} | terms_hash={glossary.get('terms_hash')}")
    print(f"[AI REWRITER] Total subtitles to process: {len(subtitles)}")
    
    # Detect language from first few subtitles
    from services.tts_engine import detect_language
    sample_text = " ".join([sub['text'] for sub in subtitles[:5]])
    detected_lang = detect_language(sample_text)
    print(f"[AI REWRITER] Detected language: {detected_lang.upper()}")
    print(f"[AI REWRITER] {provider.upper()} Model: {model}")
    print("=" * 80)

    try:
        lang_pair = (
            f"{detected_lang}:vi:{PROMPT_VERSION}:{GLOSSARY_VERSION}:{topic}:"
            f"{glossary.get('source_hash')}:{glossary.get('terms_hash')}"
        )
        texts = [sub["text"] for sub in subtitles]
        cached_map = get_cached_translations(texts, lang_pair)
        
        cached_subtitles = []
        uncached_subtitles = []
        
        for sub in subtitles:
            original_text = sub["text"]
            if original_text in cached_map:
                cached_text = auto_replace_it_terms(cached_map[original_text], topic_mapping)
                cache_validation_error = validate_translated_line(
                    original_text,
                    cached_text,
                    detected_lang,
                    detect_language,
                )
                if not cache_validation_error and detected_lang == "en":
                    cache_validation_error = validate_preserved_terms(original_text, cached_text, preserve_terms)
                if cache_validation_error:
                    print(
                        f"[AI REWRITER] Ignoring invalid translation cache for subtitle {sub['index']}: "
                        f"{cache_validation_error}"
                    )
                    uncached_subtitles.append(sub)
                    continue
                cached_subtitles.append({
                    "index": sub["index"],
                    "text": cached_text,
                    "start_ms": sub["start_ms"],
                    "end_ms": sub["end_ms"]
                })
            else:
                uncached_subtitles.append(sub)
                
        if not uncached_subtitles:
            print("[AI REWRITER] 100% of subtitles found in cache. Bypassing LLM rewrite entirely.")
            await pm.update(job_id, 40, "Reusing translated subtitles from cache.")
            cached_subtitles.sort(key=lambda x: x["index"])
            metadata = build_translation_metadata(
                provider=provider,
                model=model,
                source_lang=detected_lang,
                topic=topic,
                glossary=glossary,
                cache_hits=len(cached_subtitles),
                translated_count=len(cached_subtitles),
                ai_success_batches=0,
                fallback_count=0,
                validated=True,
            )
            save_translation_preview(job_id, subtitles, cached_subtitles, metadata)
            return cached_subtitles, metadata
            
        print(f"[AI REWRITER] Cache hit: {len(cached_subtitles)}/{len(subtitles)} subtitles. Translating {len(uncached_subtitles)} remaining subtitles.")
        if pm and job_id:
            await pm.update(job_id, 25, f"Đang dịch {len(uncached_subtitles)} phụ đề bằng AI ({provider.upper()})...")
        
        batch_size = TRANSLATION_BATCH_SIZE
        batches = [uncached_subtitles[i:i + batch_size] for i in range(0, len(uncached_subtitles), batch_size)]
        total_batches = len(batches)
        
        completed_batches = 0
        ai_success_count = 0
        dict_fallback_count = 0
        used_provider = provider
        used_model = model
        
        exclude_providers = []
        llm_semaphore = asyncio.Semaphore(3)
        
        async def process_batch(batch: List[Dict], batch_idx: int) -> List[Dict]:
            nonlocal completed_batches, ai_success_count, dict_fallback_count, exclude_providers, used_provider, used_model
            
            placeholder_map = {}
            term_to_placeholder = {}
            protected_batch = []
            for sub in batch:
                protected_text = sub["text"]
                if detected_lang == "en":
                    protected_text = protect_it_terms(protected_text, preserve_terms, placeholder_map, term_to_placeholder)
                protected_batch.append({**sub, "protected_text": protected_text})
            protected_by_index = {sub["index"]: sub["protected_text"] for sub in protected_batch}

            input_text = "\n".join([
                f"{sub['index']}. {sub['protected_text']}"
                for sub in protected_batch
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
- GIỮ NGUYÊN 100% mọi placeholder dạng __IT_TERM_001__. KHÔNG dịch, KHÔNG sửa, KHÔNG thêm dấu cách vào placeholder.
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

🔒 PLACEHOLDER THUẬT NGỮ
Các token dạng __IT_TERM_001__ đại diện cho thuật ngữ IT đã bị khóa. Hãy giữ nguyên token đó trong output.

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

            prompt = build_subtitle_translation_prompt(
                detected_lang=detected_lang,
                input_text=input_text,
                preserve_terms=preserve_terms,
                glossary=glossary,
            )

            max_retries = 3
            response_text = None
            used_ai = False

            def clean_and_validate_translation(original: Dict, raw_text: str) -> tuple[str | None, str | None]:
                cleaned_text = raw_text.strip()
                cleaned_text = restore_it_terms(cleaned_text, placeholder_map)
                # Dọn dẹp các placeholder tag dư thừa nếu có
                cleaned_text = re.sub(r"__IT_TERM_\d+__", "", cleaned_text)
                cleaned_text = re.sub(r"\s+", " ", cleaned_text).strip()
                # Luôn áp dụng hậu xử lý bằng từ điển để ép toàn bộ các thuật ngữ IT tiếng Việt lỡ bị dịch sai quay lại tiếng Anh.
                final_text = auto_replace_it_terms(cleaned_text, topic_mapping)
                final_text = normalize_short_translation(final_text)
                if detected_lang == "en":
                    final_text = restore_missing_preserved_terms(
                        original["text"],
                        final_text,
                        preserve_terms,
                    )
                validation_error = validate_translated_line(
                    original["text"],
                    final_text,
                    detected_lang,
                    detect_language,
                )
                if not validation_error and detected_lang == "en":
                    validation_error = validate_preserved_terms(original["text"], final_text, preserve_terms)
                return (None, validation_error) if validation_error else (final_text, None)

            async def repair_missing_translations(missing_indexes: list[int]) -> list[Dict]:
                if not missing_indexes or detected_lang != "en":
                    return []

                repair_subtitles = [sub for sub in batch if sub["index"] in missing_indexes]
                repair_input = "\n".join([
                    f"{sub['index']}. {protected_by_index.get(sub['index'], sub['text'])}"
                    for sub in repair_subtitles
                ])
                repair_prompt = f"""You are repairing a failed English-to-Vietnamese subtitle translation.
Translate every input line into natural spoken Vietnamese.
Keep the original index number.
Keep all IT terms and placeholders like __IT_TERM_001__ unchanged.
If you are unsure whether a word is an IT term, keep it in English.
Known preserved IT terms: {", ".join(preserve_terms[:200])}
Return only lines in this exact format: index. translated text
Do not skip any index.

INPUT:
{repair_input}

OUTPUT:
"""
                repaired = []
                for repair_attempt in range(2):
                    current_provider = "LLM"
                    try:
                        async with llm_semaphore:
                            current_client, current_model, current_provider = get_llm_client_and_model(exclude_providers)
                            print(
                                f"[AI REWRITER] Repairing {len(missing_indexes)} invalid/missing subtitles "
                                f"for batch {batch_idx} via {current_provider.upper()} "
                                f"(attempt {repair_attempt + 1}/2)..."
                            )
                            resp = await asyncio.to_thread(
                                current_client.chat.completions.create,
                                model=current_model,
                                messages=[{"role": "user", "content": repair_prompt}],
                                temperature=0.1,
                                max_tokens=1200,
                            )

                        repaired_by_index = {}
                        for line in resp.choices[0].message.content.strip().split("\n"):
                            parsed_line = parse_indexed_translation_line(line)
                            if not parsed_line:
                                continue
                            idx, text = parsed_line
                            original = next((s for s in repair_subtitles if s["index"] == idx), None)
                            if not original:
                                continue
                            final_text, validation_error = clean_and_validate_translation(original, text)
                            if validation_error:
                                print(
                                    f"[AI REWRITER] Repair validation failed for subtitle {idx}: "
                                    f"{validation_error}. Output='{text[:80]}'"
                                )
                                continue
                            repaired_by_index[idx] = {
                                "index": idx,
                                "text": final_text,
                                "start_ms": original["start_ms"],
                                "end_ms": original["end_ms"],
                            }

                        repaired = [repaired_by_index[idx] for idx in missing_indexes if idx in repaired_by_index]
                        if len(repaired) == len(missing_indexes):
                            return repaired
                    except Exception as repair_err:
                        print(f"[AI REWRITER] Repair attempt failed for batch {batch_idx}: {repair_err}")
                        if (_is_rate_limit_error(repair_err) or _is_provider_access_error(repair_err)) and current_provider not in exclude_providers:
                            exclude_providers.append(current_provider)
                            print(
                                f"[AI REWRITER] {current_provider.upper()} is unavailable for this request; "
                                "switching remaining repair requests to a fallback provider."
                            )
                    await asyncio.sleep(1)

                return repaired

            for attempt in range(max_retries):
                current_provider = "LLM"
                try:
                    async with llm_semaphore:
                        # Select the provider only after acquiring a request slot. This
                        # lets queued batches observe a provider excluded by an earlier
                        # 429 instead of all capturing the same rate-limited client.
                        current_client, current_model, current_provider = get_llm_client_and_model(exclude_providers)
                        if pm and job_id:
                            await pm.update(
                                job_id,
                                25 + int((completed_batches / total_batches) * 15),
                                f"Đang dịch nhóm {batch_idx}/{total_batches} ({len(batch)} câu) qua {current_provider.upper()} ({current_model})..."
                            )
                        print(f"[AI REWRITER] Calling {current_provider.upper()} API (batch {batch_idx}, attempt {attempt+1}/{max_retries})...")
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
                    used_provider = current_provider
                    used_model = current_model
                    print(f"[AI REWRITER] SUCCESS: Batch {batch_idx} Response received successfully via {current_provider.upper()}!")
                    break
                    
                except Exception as e:
                    failed_provider = current_provider
                        
                    print(f"[AI REWRITER] ERROR: {failed_provider.upper()} API error batch {batch_idx} (attempt {attempt+1}): {e}")
                    
                    if _is_rate_limit_error(e):
                        print(
                            f"[AI REWRITER] WARNING: {failed_provider.upper()} reached its rate limit. "
                            "Switching queued and retry requests to a fallback provider."
                        )
                        if failed_provider not in exclude_providers:
                            exclude_providers.append(failed_provider)
                    elif _is_provider_access_error(e):
                        print(f"[AI REWRITER] WARNING: Permanent error with {failed_provider.upper()}. Excluding from future attempts.")
                        if failed_provider not in exclude_providers:
                            exclude_providers.append(failed_provider)
                    else:
                        print(f"[AI REWRITER] WARNING: API error ({e}) with {failed_provider.upper()}. Switching to fallback provider.")
                        if failed_provider not in exclude_providers:
                            exclude_providers.append(failed_provider)
                            
                    if attempt == max_retries - 1:
                        if detected_lang == "en":
                            raise RuntimeError(
                                f"English to Vietnamese translation failed for batch {batch_idx}; "
                                "refusing to use the original English subtitles for TTS."
                            )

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
            validation_errors = []
            lines = response_text.strip().split("\n")
            
            new_translations = {}

            for line in lines:
                line = line.strip()
                if not line or line.startswith("#") or line.startswith("-"):
                    continue

                parsed_line = parse_indexed_translation_line(line)
                if not parsed_line:
                    continue

                try:
                    idx, text = parsed_line
                    original = next((s for s in batch if s["index"] == idx), None)

                    if original:
                        final_text, validation_error = clean_and_validate_translation(original, text)
                        if validation_error:
                            validation_errors.append(f"{idx}: {validation_error}")
                            print(
                                f"[AI REWRITER] Validation failed for subtitle {idx}: "
                                f"{validation_error}. Source='{original['text'][:80]}', Output='{text[:80]}'"
                            )
                            continue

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

            parsed_indexes = {item["index"] for item in batch_rewritten}
            expected_indexes = {sub["index"] for sub in batch}
            missing_indexes = sorted(expected_indexes - parsed_indexes)

            if detected_lang == "en" and missing_indexes:
                repaired_items = await repair_missing_translations(missing_indexes)
                if repaired_items:
                    repaired_indexes = {item["index"] for item in repaired_items}
                    batch_rewritten.extend(repaired_items)
                    for item in repaired_items:
                        original = next((s for s in batch if s["index"] == item["index"]), None)
                        if original:
                            new_translations[original["text"]] = item["text"]
                    missing_indexes = sorted(idx for idx in missing_indexes if idx not in repaired_indexes)

            if detected_lang == "en" and missing_indexes:
                print(f"[AI REWRITER] WARNING: {len(missing_indexes)} subtitles failed validation in batch {batch_idx} after repair: {missing_indexes}. Using dictionary fallback for missing lines.")
                for sub in batch:
                    if sub["index"] in missing_indexes:
                        fallback_text = auto_replace_it_terms(sub["text"], topic_mapping)
                        batch_rewritten.append({
                            "index": sub["index"],
                            "text": fallback_text,
                            "start_ms": sub["start_ms"],
                            "end_ms": sub["end_ms"]
                        })
                batch_rewritten.sort(key=lambda x: x["index"])

            if detected_lang != "en" and missing_indexes:
                for sub in batch:
                    if sub["index"] in parsed_indexes:
                        continue
                    batch_rewritten.append({
                        "index": sub["index"],
                        "text": auto_replace_it_terms(sub["text"], topic_mapping),
                        "start_ms": sub["start_ms"],
                        "end_ms": sub["end_ms"],
                    })
            
            # Save newly translated batch to cache immediately
            if new_translations:
                save_translations_to_cache(new_translations, lang_pair)
            
            # If parsing failed completely, fallback
            if not batch_rewritten:
                if detected_lang == "en":
                    raise RuntimeError(
                        f"Could not parse Vietnamese translation output for batch {batch_idx}; "
                        "refusing to use the original English subtitles for TTS."
                    )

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

        metadata = build_translation_metadata(
            provider=used_provider,
            model=used_model,
            source_lang=detected_lang,
            topic=topic,
            glossary=glossary,
            cache_hits=len(cached_subtitles),
            translated_count=len(rewritten),
            ai_success_batches=ai_success_count,
            fallback_count=dict_fallback_count,
            validated=True,
        )
        save_translation_preview(job_id, subtitles, rewritten, metadata)
        return rewritten, metadata

    except Exception as e:
        print("\n" + "!" * 80)
        print(f"[AI REWRITER] CRITICAL ERROR: {e}")
        print(f"[AI REWRITER] Error type: {type(e).__name__}")
        import traceback
        traceback.print_exc()
        print("!" * 80)
        
        # Emergency Fallback
        if detected_lang == "en":
            raise RuntimeError(
                "English to Vietnamese translation failed; refusing to generate TTS from original English subtitles."
            ) from e

        fallback_result = []
        for sub in subtitles:
            if detected_lang == "vi":
                replaced_text = auto_replace_it_terms(sub['text'], topic_mapping)
            else:
                replaced_text = sub['text']
            
            fallback_result.append({
                "index": sub["index"],
                "text": replaced_text,
                "start_ms": sub["start_ms"],
                "end_ms": sub["end_ms"]
            })
        metadata = build_translation_metadata(
            provider=provider,
            model=model,
            source_lang=detected_lang,
            topic=topic,
            glossary=glossary,
            cache_hits=0,
            translated_count=len(fallback_result),
            ai_success_batches=0,
            fallback_count=len(fallback_result),
            validated=detected_lang == "vi",
        )
        save_translation_preview(job_id, subtitles, fallback_result, metadata)
        return fallback_result, metadata
