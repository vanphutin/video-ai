import os
import json
import time
import inspect
from datetime import datetime
from pathlib import Path
from typing import Dict, Any, List

# Exchange rate: 1 USD = 25,000 VND
USD_TO_VND = 25000

# API Pricing per 1,000,000 tokens (in USD)
MODEL_PRICES = {
    # OpenAI Models
    "gpt-4o-mini": {"input": 0.150, "output": 0.600},
    "gpt-4o": {"input": 5.000, "output": 15.000},
    "tts-1": {"input": 15.000, "output": 0.000},
    "gpt-4o-mini-tts": {"input": 15.000, "output": 0.000},
    "azure-tts": {"input": 16.000, "output": 0.000},
    # Groq Models
    "llama-3.3-70b-versatile": {"input": 0.590, "output": 0.790},
    "llama3-70b-8192": {"input": 0.590, "output": 0.790},
    "llama3-8b-8192": {"input": 0.050, "output": 0.080},
    "mixtral-8x7b-32768": {"input": 0.270, "output": 0.270},
    # Gemini Fallback (if any)
    "gemini-1.5-flash": {"input": 0.075, "output": 0.300},
    "gemini-1.5-pro": {"input": 1.250, "output": 5.000},
}

DATA_DIR = Path(__file__).parent.parent / "data"
USAGE_FILE = DATA_DIR / "ai_usage.json"
KEYS_FILE = DATA_DIR / "custom_keys.json"
SUPPORTED_API_KEYS = {
    "OPENAI_API_KEY",
    "OPENAI_ADMIN_KEY",
    "GROQ_API_KEY",
    "GEMINI_API_KEY",
}

def ensure_data_dir():
    """Ensure data folder exists"""
    os.makedirs(DATA_DIR, exist_ok=True)

def load_custom_keys() -> Dict[str, str]:
    """Load user overridden API Keys"""
    ensure_data_dir()
    if KEYS_FILE.exists():
        try:
            with open(KEYS_FILE, "r", encoding="utf-8") as f:
                stored = json.load(f)
                return {
                    key: value
                    for key, value in stored.items()
                    if key in SUPPORTED_API_KEYS
                }
        except Exception as e:
            print(f"[COST TRACKER] Error reading custom keys: {e}")
    return {}

def save_custom_keys(keys: Dict[str, str]):
    """Save custom API Keys"""
    ensure_data_dir()
    filtered = load_custom_keys()
    filtered.update({
        k: str(v).strip() for k, v in keys.items()
        if k in SUPPORTED_API_KEYS
        and str(v).strip()
    })
    try:
        with open(KEYS_FILE, "w", encoding="utf-8") as f:
            json.dump(filtered, f, indent=2, ensure_ascii=False)
        
        # Apply immediately to environment variables
        for k, v in filtered.items():
            if not v:
                continue
            os.environ[k] = v
            # Also sync settings instance if imported
            try:
                from config.settings import settings
                setattr(settings, k, v)
            except ImportError:
                pass
    except Exception as e:
        print(f"[COST TRACKER] Error saving custom keys: {e}")

def init_custom_keys():
    """Load custom keys and apply them to environment variables and settings on startup"""
    keys = load_custom_keys()
    for k, v in keys.items():
        value = str(v).strip() if v is not None else ""
        if value:
            os.environ[k] = value
            try:
                from config.settings import settings
                setattr(settings, k, value)
            except ImportError:
                pass

def _empty_usage_bucket() -> Dict[str, Any]:
    return {
        "calls": 0,
        "prompt_tokens": 0,
        "completion_tokens": 0,
        "total_tokens": 0,
        "cost_usd": 0.0,
        "cost_vnd": 0.0,
    }

def _add_to_usage_bucket(bucket: Dict[str, Any], prompt_tokens: int, completion_tokens: int, cost_usd: float, cost_vnd: float, calls: int = 1):
    bucket["calls"] = int(bucket.get("calls", 0)) + calls
    bucket["prompt_tokens"] = int(bucket.get("prompt_tokens", 0)) + prompt_tokens
    bucket["completion_tokens"] = int(bucket.get("completion_tokens", 0)) + completion_tokens
    bucket["total_tokens"] = int(bucket.get("total_tokens", 0)) + prompt_tokens + completion_tokens
    bucket["cost_usd"] = float(bucket.get("cost_usd", 0.0)) + cost_usd
    bucket["cost_vnd"] = float(bucket.get("cost_vnd", 0.0)) + cost_vnd

def _backfill_breakdowns_from_logs(stats: Dict[str, Any]):
    """Build provider/model breakdowns for older usage files that only had rolling logs."""
    if stats.get("provider_stats"):
        return

    provider_stats: Dict[str, Dict[str, Any]] = {}
    model_stats: Dict[str, Dict[str, Any]] = {}
    logged_prompt = 0
    logged_completion = 0
    logged_cost_usd = 0.0
    logged_cost_vnd = 0.0

    for log in stats.get("logs", []):
        provider = str(log.get("provider") or "other").lower()
        model = str(log.get("model") or "unknown")
        prompt = int(log.get("prompt_tokens", 0) or 0)
        completion = int(log.get("completion_tokens", 0) or 0)
        cost_usd = float(log.get("cost_usd", 0.0) or 0.0)
        cost_vnd = float(log.get("cost_vnd", 0.0) or 0.0)
        _add_to_usage_bucket(provider_stats.setdefault(provider, _empty_usage_bucket()), prompt, completion, cost_usd, cost_vnd)
        _add_to_usage_bucket(model_stats.setdefault(model, _empty_usage_bucket()), prompt, completion, cost_usd, cost_vnd)
        logged_prompt += prompt
        logged_completion += completion
        logged_cost_usd += cost_usd
        logged_cost_vnd += cost_vnd

    legacy_prompt = max(0, int(stats.get("total_prompt_tokens", 0) or 0) - logged_prompt)
    legacy_completion = max(0, int(stats.get("total_completion_tokens", 0) or 0) - logged_completion)
    legacy_cost_usd = max(0.0, float(stats.get("total_cost_usd", 0.0) or 0.0) - logged_cost_usd)
    legacy_cost_vnd = max(0.0, float(stats.get("total_cost_vnd", 0.0) or 0.0) - logged_cost_vnd)

    if legacy_prompt or legacy_completion or legacy_cost_usd:
        _add_to_usage_bucket(
            provider_stats.setdefault("legacy_unclassified", _empty_usage_bucket()),
            legacy_prompt,
            legacy_completion,
            legacy_cost_usd,
            legacy_cost_vnd,
            calls=0,
        )
        stats["breakdown_is_partial"] = True

    stats["provider_stats"] = provider_stats
    stats["model_stats"] = model_stats

def get_stats() -> Dict[str, Any]:
    """Read usage statistics"""
    ensure_data_dir()
    defaults = {
        "total_prompt_tokens": 0,
        "total_completion_tokens": 0,
        "total_tokens": 0,
        "total_cost_usd": 0.0,
        "total_cost_vnd": 0.0,
        "provider_stats": {},
        "model_stats": {},
        "monthly_stats": {},
        "breakdown_is_partial": False,
        "logs": []
    }
    if not USAGE_FILE.exists():
        return defaults
    try:
        with open(USAGE_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            # Guarantee all keys exist
            for k, v in defaults.items():
                if k not in data:
                    data[k] = v
            _backfill_breakdowns_from_logs(data)
            return data
    except Exception as e:
        print(f"[COST TRACKER] Error reading usage statistics: {e}")
        return defaults

def reset_stats():
    """Reset cost and token counts to zero"""
    ensure_data_dir()
    default_stats = {
        "total_prompt_tokens": 0,
        "total_completion_tokens": 0,
        "total_tokens": 0,
        "total_cost_usd": 0.0,
        "total_cost_vnd": 0.0,
        "provider_stats": {},
        "model_stats": {},
        "monthly_stats": {},
        "breakdown_is_partial": False,
        "logs": []
    }
    try:
        with open(USAGE_FILE, "w", encoding="utf-8") as f:
            json.dump(default_stats, f, indent=2, ensure_ascii=False)
    except Exception as e:
        print(f"[COST TRACKER] Error resetting stats: {e}")

def track_usage(provider: str, model: str, prompt_tokens: int, completion_tokens: int, feature_name: str = None):
    """Calculate cost and log the LLM usage metrics"""
    ensure_data_dir()
    
    # Calculate costs using sorted substring matching
    rates = None
    model_lower = model.lower()
    sorted_keys = sorted(MODEL_PRICES.keys(), key=len, reverse=True)
    for m_key in sorted_keys:
        if m_key.lower() in model_lower:
            rates = MODEL_PRICES[m_key]
            break
            
    if not rates:
        rates = {"input": 1.0, "output": 2.0} # fallback
    
    # Price is per 1M tokens
    cost_usd = ((prompt_tokens * rates["input"]) + (completion_tokens * rates["output"])) / 1000000.0
    cost_vnd = cost_usd * USD_TO_VND
    
    # Load current stats
    stats = get_stats()
    
    provider_key = (provider or "other").lower()
    model_key = model or "unknown"
    now = datetime.now()
    month_key = now.strftime("%Y-%m")
    total_units = prompt_tokens + completion_tokens

    # Update total counters
    stats["total_prompt_tokens"] += prompt_tokens
    stats["total_completion_tokens"] += completion_tokens
    stats["total_tokens"] = stats["total_prompt_tokens"] + stats["total_completion_tokens"]
    stats["total_cost_usd"] += cost_usd
    stats["total_cost_vnd"] += cost_vnd

    def bump(bucket: Dict[str, Any]):
        bucket["calls"] = int(bucket.get("calls", 0)) + 1
        bucket["prompt_tokens"] = int(bucket.get("prompt_tokens", 0)) + prompt_tokens
        bucket["completion_tokens"] = int(bucket.get("completion_tokens", 0)) + completion_tokens
        bucket["total_tokens"] = int(bucket.get("total_tokens", 0)) + total_units
        bucket["cost_usd"] = float(bucket.get("cost_usd", 0.0)) + cost_usd
        bucket["cost_vnd"] = float(bucket.get("cost_vnd", 0.0)) + cost_vnd

    provider_stats = stats.setdefault("provider_stats", {})
    bump(provider_stats.setdefault(provider_key, {}))

    model_stats = stats.setdefault("model_stats", {})
    bump(model_stats.setdefault(model_key, {}))

    monthly_stats = stats.setdefault("monthly_stats", {})
    month_stats = monthly_stats.setdefault(month_key, {
        "total_prompt_tokens": 0,
        "total_completion_tokens": 0,
        "total_tokens": 0,
        "total_cost_usd": 0.0,
        "total_cost_vnd": 0.0,
        "provider_stats": {},
        "model_stats": {},
    })
    month_stats["total_prompt_tokens"] = int(month_stats.get("total_prompt_tokens", 0)) + prompt_tokens
    month_stats["total_completion_tokens"] = int(month_stats.get("total_completion_tokens", 0)) + completion_tokens
    month_stats["total_tokens"] = int(month_stats.get("total_tokens", 0)) + total_units
    month_stats["total_cost_usd"] = float(month_stats.get("total_cost_usd", 0.0)) + cost_usd
    month_stats["total_cost_vnd"] = float(month_stats.get("total_cost_vnd", 0.0)) + cost_vnd
    bump(month_stats.setdefault("provider_stats", {}).setdefault(provider_key, {}))
    bump(month_stats.setdefault("model_stats", {}).setdefault(model_key, {}))
    
    # Resolve feature name from stack trace if not provided
    if not feature_name:
        feature_name = resolve_caller_feature()
        
    # Append log entry
    log_entry = {
        "timestamp": now.isoformat(),
        "provider": provider_key,
        "model": model,
        "feature": feature_name,
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "total_tokens": prompt_tokens + completion_tokens,
        "cost_usd": round(cost_usd, 6),
        "cost_vnd": round(cost_vnd, 2)
    }
    
    # Keep last 200 logs to prevent file from growing indefinitely
    stats["logs"].insert(0, log_entry)
    stats["logs"] = stats["logs"][:200]
    
    try:
        with open(USAGE_FILE, "w", encoding="utf-8") as f:
            json.dump(stats, f, indent=2, ensure_ascii=False)
    except Exception as e:
        print(f"[COST TRACKER] Error saving usage: {e}")

def resolve_caller_feature() -> str:
    """Analyze stack trace to determine which feature triggered the LLM"""
    try:
        stack = inspect.stack()
        for frame in stack:
            filename = frame.filename
            func_name = frame.function
            filename_lower = filename.lower()
            
            if "learning_modules_ai.py" in filename_lower:
                if "generate_quiz" in func_name:
                    return "Tạo câu hỏi trắc nghiệm"
                elif "generate_practice" in func_name:
                    return "Tạo bài thực hành"
                elif "generate_scenario_lab" in func_name:
                    return "Tạo bài Lab tổng hợp"
                elif "evaluate_practice" in func_name:
                    return "Chấm điểm Thực hành"
                elif "evaluate_lab" in func_name:
                    return "AI Mentor chấm điểm Lab"
                elif "get_lab_hint" in func_name:
                    return "Gợi ý Lab tổng hợp"
                return f"Học tập AI ({func_name})"
                
            elif "learning_ai.py" in filename_lower:
                return "Tóm tắt Video & Ghi chú"
                
            elif "ai_rewriter.py" in filename_lower:
                return "Lồng tiếng (Dịch phụ đề)"
                
            elif "tts_engine.py" in filename_lower:
                return "Tạo giọng nói AI (TTS)"
                
        return "Yêu cầu LLM chung"
    except Exception:
        return "Cuộc gọi LLM"


# ─── LLM Client Proxy Wrapper Classes ──────────────────────────────────────────

class CompletionsProxy:
    def __init__(self, completions, provider, model_default):
        self._completions = completions
        self.provider = provider
        self.model_default = model_default

    def create(self, *args, **kwargs):
        # Call original API
        resp = self._completions.create(*args, **kwargs)
        
        # Intercept and log
        try:
            model = kwargs.get("model", self.model_default)
            if hasattr(resp, "usage") and resp.usage:
                track_usage(
                    provider=self.provider,
                    model=model,
                    prompt_tokens=resp.usage.prompt_tokens,
                    completion_tokens=resp.usage.completion_tokens
                )
        except Exception as e:
            print(f"[COST TRACKER PROXY] Failed to track usage: {e}")
            
        return resp

class ChatProxy:
    def __init__(self, chat, provider, model_default):
        self._chat = chat
        self.completions = CompletionsProxy(chat.completions, provider, model_default)

class LLMClientProxy:
    """Wrapper that intercepts LLM calls to automatically track token counts"""
    def __init__(self, client, provider, model_default):
        self._client = client
        self.chat = ChatProxy(client.chat, provider, model_default)

    def __getattr__(self, name):
        return getattr(self._client, name)
