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

def ensure_data_dir():
    """Ensure data folder exists"""
    os.makedirs(DATA_DIR, exist_ok=True)

def load_custom_keys() -> Dict[str, str]:
    """Load user overridden API Keys"""
    ensure_data_dir()
    if KEYS_FILE.exists():
        try:
            with open(KEYS_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"[COST TRACKER] Error reading custom keys: {e}")
    return {}

def save_custom_keys(keys: Dict[str, str]):
    """Save custom API Keys"""
    ensure_data_dir()
    filtered = {
        k: v.strip() for k, v in keys.items() 
        if k in ("OPENAI_API_KEY", "GROQ_API_KEY", "GEMINI_API_KEY")
    }
    try:
        with open(KEYS_FILE, "w", encoding="utf-8") as f:
            json.dump(filtered, f, indent=2, ensure_ascii=False)
        
        # Apply immediately to environment variables
        for k, v in filtered.items():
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
        if v is not None:
            os.environ[k] = v
            try:
                from config.settings import settings
                setattr(settings, k, v)
            except ImportError:
                pass

def get_stats() -> Dict[str, Any]:
    """Read usage statistics"""
    ensure_data_dir()
    defaults = {
        "total_prompt_tokens": 0,
        "total_completion_tokens": 0,
        "total_tokens": 0,
        "total_cost_usd": 0.0,
        "total_cost_vnd": 0.0,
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
    
    # Update total counters
    stats["total_prompt_tokens"] += prompt_tokens
    stats["total_completion_tokens"] += completion_tokens
    stats["total_tokens"] = stats["total_prompt_tokens"] + stats["total_completion_tokens"]
    stats["total_cost_usd"] += cost_usd
    stats["total_cost_vnd"] += cost_vnd
    
    # Resolve feature name from stack trace if not provided
    if not feature_name:
        feature_name = resolve_caller_feature()
        
    # Append log entry
    log_entry = {
        "timestamp": datetime.now().isoformat(),
        "provider": provider,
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
