import hashlib
import asyncio
import json
import os
import re
import time
from pathlib import Path
from typing import Any, Dict, Iterable, List

from utils.llm_client import get_llm_client_and_model


GLOSSARY_VERSION = "it_terms_dynamic_v1"
IT_TERMS_PATH = Path(__file__).parent.parent / "config" / "it_terms.json"
GLOSSARY_CACHE_DIR = Path("temp") / "glossary_cache"


DEFAULT_BAD_TRANSLATION_MAPPING = {
    "hình ảnh docker": "docker image",
    "hình ảnh": "image",
    "thùng chứa": "container",
    "vùng chứa": "container",
    "bộ chứa": "container",
    "nhóm": "pod",
    "nhóm pods": "pods",
    "triển khai": "deployment",
    "dịch vụ": "service",
    "điểm cuối": "endpoint",
    "giao diện lập trình ứng dụng": "API",
    "thiết bị đầu cuối": "terminal",
    "dòng lệnh": "command line",
    "mã nguồn": "source code",
    "kho lưu trữ": "repository",
    "phụ thuộc": "dependency",
    "nhà cung cấp": "provider",
}

BASE_PRESERVE_TERMS = {
    "AI", "API", "SDK", "CLI", "HTTP", "HTTPS", "DNS", "IP", "URL", "URI",
    "JSON", "YAML", "XML", "SQL", "NoSQL", "GraphQL", "REST", "gRPC",
    "HTML", "CSS", "DOM", "CPU", "GPU", "RAM",
    "AWS", "Azure", "GCP", "EC2", "EKS", "ECS", "S3", "IAM", "VPC",
    "Docker", "Dockerfile", "docker compose", "container", "containers",
    "image", "images", "registry", "repository",
    "Kubernetes", "k8s", "kubectl", "pod", "pods", "node", "nodes",
    "deployment", "deployments", "service", "services", "namespace",
    "ingress", "helm", "minikube",
    "Terraform", "provider", "resource", "state", "tfstate", "HCL",
    "Node.js", "Node", "npm", "yarn", "pnpm", "npx", "TypeScript",
    "JavaScript", "React", "Vue", "Angular", "NestJS", "Nest", "Express",
    "controller", "provider", "module", "decorator", "dependency injection",
    "server", "backend", "frontend", "database", "endpoint", "request",
    "response", "class", "function", "method", "variable", "object", "array",
    "string", "boolean", "package", "library", "framework", "terminal",
    "command", "shell", "bash", "PowerShell", "Git", "GitHub", "GitLab",
    "branch", "commit", "push", "pull", "merge", "CI/CD", "DevOps",
}

ALWAYS_PRESERVE_PATTERNS = [
    r"\b[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)+\b",
    r"\b[A-Z][A-Z0-9]{1,}(?:/[A-Z0-9]+)?\b",
    r"\b[A-Za-z]+[A-Z][A-Za-z0-9]*\b",
    r"\b[A-Za-z0-9_-]+(?:/[A-Za-z0-9_.-]+)+\b",
    r"\b[A-Za-z0-9_-]+(?:-[A-Za-z0-9_-]+){1,}\b",
    r"\b(?:kubectl|docker|terraform|npm|yarn|pnpm|npx|node|nest|ng|git|aws|az|pip|python|uvicorn|helm|minikube|serverless)\b(?:[ \t]+[A-Za-z0-9_./:=@-]+){0,4}",
    r"\b(?:[a-zA-Z_][A-Za-z0-9_]*=)[A-Za-z0-9_./:@-]+\b",
]

IT_CONTEXT_HINTS = {
    "api", "app", "application", "backend", "build", "class", "cli", "cloud",
    "cluster", "code", "command", "compile", "config", "container", "controller",
    "database", "deploy", "deployment", "docker", "endpoint", "framework",
    "frontend", "function", "github", "helm", "install", "javascript", "json",
    "kubernetes", "library", "module", "nestjs", "node", "npm", "package",
    "pod", "provider", "react", "repository", "resource", "route", "sdk",
    "server", "service", "terraform", "typescript", "yaml",
}


def _load_terms_file() -> Dict[str, Any]:
    if not IT_TERMS_PATH.exists():
        return {}
    try:
        with open(IT_TERMS_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as exc:
        print(f"[IT TERMS] Failed to read {IT_TERMS_PATH}: {exc}")
        return {}


def _normalize_term(term: str) -> str:
    cleaned = str(term or "").strip().strip(".,;:!?()[]{}\"'`")
    return re.sub(r"\s+", " ", cleaned)


def _dedupe_terms(terms: Iterable[str]) -> List[str]:
    seen = {}
    for raw in terms:
        term = _normalize_term(raw)
        if len(term) < 2:
            continue
        key = term.lower()
        if key not in seen:
            seen[key] = term
    return sorted(seen.values(), key=lambda value: (-len(value), value.lower()))


def _expand_variants(terms: Iterable[str]) -> List[str]:
    expanded = set()
    for term in terms:
        normalized = _normalize_term(term)
        if not normalized:
            continue
        expanded.add(normalized)
        if re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]{2,}", normalized) and not normalized.lower().endswith("s"):
            expanded.add(f"{normalized}s")
    return _dedupe_terms(expanded)


def _extract_by_patterns(text: str, patterns: Iterable[str]) -> List[str]:
    terms = []
    for pattern in patterns:
        for match in re.finditer(pattern, text):
            value = _normalize_term(match.group(0))
            if value:
                terms.append(value)
    return terms


def _extract_contextual_english_terms(text: str) -> List[str]:
    terms = []
    tokens = re.findall(r"\b[A-Za-z][A-Za-z0-9_.-]{2,}\b", text)
    for token in tokens:
        lower = token.lower()
        if lower in IT_CONTEXT_HINTS:
            terms.append(token)
            continue
        if re.search(r"[A-Z]", token[1:]):
            terms.append(token)
            continue
        if "." in token or "-" in token or "_" in token:
            terms.append(token)
    return terms


def get_base_glossary() -> Dict[str, Any]:
    data = _load_terms_file()
    terms = set(BASE_PRESERVE_TERMS)
    mapping = dict(DEFAULT_BAD_TRANSLATION_MAPPING)
    patterns = list(ALWAYS_PRESERVE_PATTERNS)
    context_rules = data.get("context_rules", {})

    terms.update(data.get("base_preserve_terms", []))
    mapping.update(data.get("bad_translation_mapping", {}))
    patterns.extend(data.get("always_preserve_patterns", []))

    for topic_data in data.get("topics", {}).values():
        terms.update(topic_data.get("preserve", []))
        mapping.update(topic_data.get("mapping", {}))

    return {
        "base_preserve_terms": _expand_variants(terms),
        "bad_translation_mapping": mapping,
        "always_preserve_patterns": patterns,
        "context_rules": context_rules,
    }


def compute_source_hash(video_title: str, subtitles: List[Dict]) -> str:
    text = "\n".join([video_title or "", *[str(sub.get("text", "")) for sub in subtitles]])
    return hashlib.md5(text.encode("utf-8")).hexdigest()


def compute_terms_hash(terms: Iterable[str]) -> str:
    joined = "\n".join(term.lower() for term in _dedupe_terms(terms))
    return hashlib.md5(joined.encode("utf-8")).hexdigest()


def detect_terms_local(video_title: str, subtitles: List[Dict]) -> Dict[str, Any]:
    glossary = get_base_glossary()
    text = "\n".join([video_title or "", *[str(sub.get("text", "")) for sub in subtitles]])
    local_terms = []
    local_terms.extend(glossary["base_preserve_terms"])
    local_terms.extend(_extract_by_patterns(text, glossary["always_preserve_patterns"]))
    local_terms.extend(_extract_contextual_english_terms(text))
    preserved_terms = _expand_variants(local_terms)
    return {
        "preserved_terms": preserved_terms,
        "detected_terms": preserved_terms,
        "bad_translation_mapping": glossary["bad_translation_mapping"],
        "context_rules": glossary["context_rules"],
        "source_hash": compute_source_hash(video_title, subtitles),
        "glossary_version": GLOSSARY_VERSION,
        "ai_terms_used": False,
    }


def _load_cached_ai_glossary(cache_key: str) -> Dict[str, Any] | None:
    cache_path = GLOSSARY_CACHE_DIR / f"{cache_key}.json"
    if not cache_path.exists():
        return None
    try:
        with open(cache_path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as exc:
        print(f"[IT TERMS] Failed to read cached glossary {cache_path}: {exc}")
        return None


def _save_cached_ai_glossary(cache_key: str, payload: Dict[str, Any]) -> None:
    GLOSSARY_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = GLOSSARY_CACHE_DIR / f"{cache_key}.json"
    with open(cache_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    # Evict old cached files if total size of GLOSSARY_CACHE_DIR exceeds 500MB (524,288,000 bytes)
    try:
        files = []
        total_size = 0
        for f in GLOSSARY_CACHE_DIR.iterdir():
            if f.is_file() and f.suffix == ".json":
                stat = f.stat()
                total_size += stat.st_size
                files.append((f, stat.st_mtime))
        
        if total_size > 524288000:
            # Sort files by modification time (oldest first)
            files.sort(key=lambda x: x[1])
            for f, mtime in files:
                if total_size <= 524288000:
                    break
                try:
                    size = f.stat().st_size
                    f.unlink()
                    total_size -= size
                    print(f"[IT TERMS] Evicted old glossary cache file: {f.name}")
                except Exception as del_err:
                    print(f"[IT TERMS] Failed to delete cache file {f.name}: {del_err}")
    except Exception as e:
        print(f"[IT TERMS] Failed to run LRU cache eviction on glossary cache: {e}")


def _parse_json_object(content: str) -> Dict[str, Any]:
    cleaned = (content or "").strip()
    if cleaned.startswith("```json"):
        cleaned = cleaned[7:]
    if cleaned.startswith("```"):
        cleaned = cleaned[3:]
    if cleaned.endswith("```"):
        cleaned = cleaned[:-3]
    cleaned = cleaned.strip()
    match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
    return json.loads(match.group(0) if match else cleaned)


async def _extract_ai_glossary(video_title: str, subtitles: List[Dict], topic: str, source_hash: str) -> Dict[str, Any]:
    if os.getenv("IT_GLOSSARY_AI_ENABLED", "true").lower() == "false":
        return {}

    cache_key = hashlib.md5(f"{GLOSSARY_VERSION}:{topic}:{source_hash}".encode("utf-8")).hexdigest()
    cached = _load_cached_ai_glossary(cache_key)
    if cached is not None:
        return cached

    sample = "\n".join(str(sub.get("text", "")) for sub in subtitles[:80])[:12000]
    prompt = f"""You are building a technical glossary for an English-to-Vietnamese IT subtitle translator.

Goal:
- Detect ALL IT/domain terms that should stay in English in Vietnamese speech.
- Include acronyms, commands, file names, code tokens, library/framework names, cloud resources, product names, config keys, class/function/module names, and technical nouns.
- Do NOT include ordinary English filler words unless they are technical in this lesson.
- Add Vietnamese bad translations that must be rewritten back to English technical terms.

Return only valid JSON:
{{
  "preserve_terms": ["term"],
  "bad_translation_mapping": {{"Vietnamese wrong phrase": "English term"}},
  "context_rules": {{"ambiguous term": "when to preserve or translate"}}
}}

Video title:
{video_title}

Detected topic:
{topic}

Transcript sample:
{sample}
"""
    exclude_providers = []
    max_retries = 3
    try:
        timeout_seconds = max(10.0, float(os.getenv("IT_GLOSSARY_AI_TIMEOUT_SECONDS", "60")))
    except ValueError:
        timeout_seconds = 60.0

    for attempt in range(max_retries):
        provider = "unavailable"
        started_at = time.monotonic()
        try:
            client, model, provider = get_llm_client_and_model(exclude_providers)
            print(
                f"[IT TERMS] Extracting dynamic glossary via {provider.upper()} ({model}) "
                f"(attempt {attempt+1}/{max_retries}, timeout={timeout_seconds:g}s)...",
                flush=True,
            )
            response = await asyncio.wait_for(
                asyncio.to_thread(
                    client.chat.completions.create,
                    model=model,
                    messages=[{"role": "user", "content": prompt}],
                    temperature=0.0,
                    max_tokens=2000,
                    timeout=timeout_seconds,
                ),
                timeout=timeout_seconds + 5,
            )
            payload = _parse_json_object(response.choices[0].message.content)
            normalized = {
                "preserve_terms": _expand_variants(payload.get("preserve_terms", [])),
                "bad_translation_mapping": {
                    _normalize_term(k): _normalize_term(v)
                    for k, v in payload.get("bad_translation_mapping", {}).items()
                    if _normalize_term(k) and _normalize_term(v)
                },
                "context_rules": payload.get("context_rules", {}),
                "provider": provider,
                "model": model,
            }
            _save_cached_ai_glossary(cache_key, normalized)
            print(
                f"[IT TERMS] Dynamic glossary completed via {provider.upper()} "
                f"in {time.monotonic() - started_at:.1f}s.",
                flush=True,
            )
            return normalized
        except asyncio.TimeoutError:
            elapsed = time.monotonic() - started_at
            print(
                f"[IT TERMS] Dynamic glossary timed out via {provider.upper()} "
                f"after {elapsed:.1f}s (limit={timeout_seconds:g}s).",
                flush=True,
            )
            exc = TimeoutError(f"{provider} glossary request exceeded {timeout_seconds:g}s")
        except Exception as exc:
            print(
                f"[IT TERMS] Dynamic glossary extraction error with {provider} "
                f"after {time.monotonic() - started_at:.1f}s (attempt {attempt+1}): "
                f"{type(exc).__name__}: {exc}",
                flush=True,
            )

        if provider not in exclude_providers and provider != "unavailable":
            exclude_providers.append(provider)
        if attempt == max_retries - 1:
            print(
                f"[IT TERMS] Dynamic glossary skipped after {max_retries} failed attempts; "
                "continuing with the local glossary.",
                flush=True,
            )
            return {}
        await asyncio.sleep(1)


async def discover_it_terms(video_title: str, subtitles: List[Dict], topic: str) -> Dict[str, Any]:
    local = detect_terms_local(video_title, subtitles)
    ai_payload = await _extract_ai_glossary(video_title, subtitles, topic, local["source_hash"])

    preserved_terms = _expand_variants([
        *local["preserved_terms"],
        *ai_payload.get("preserve_terms", []),
    ])
    bad_mapping = dict(local["bad_translation_mapping"])
    bad_mapping.update(ai_payload.get("bad_translation_mapping", {}))
    context_rules = dict(local["context_rules"])
    context_rules.update(ai_payload.get("context_rules", {}))

    return {
        "glossary_version": GLOSSARY_VERSION,
        "source_hash": local["source_hash"],
        "terms_hash": compute_terms_hash(preserved_terms),
        "detected_terms": preserved_terms,
        "preserved_terms": preserved_terms,
        "bad_translation_mapping": bad_mapping,
        "context_rules": context_rules,
        "ai_terms_used": bool(ai_payload),
        "ai_glossary_provider": ai_payload.get("provider"),
        "ai_glossary_model": ai_payload.get("model"),
    }
