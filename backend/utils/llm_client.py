import os
from pathlib import Path
from openai import OpenAI
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent
load_dotenv(PROJECT_DIR / ".env")
load_dotenv(BACKEND_DIR / ".env", override=True)

def get_llm_client_and_model(exclude_providers: list = None):
    """
    Returns the appropriate LLM client, model name, and provider name.
    Priority order:
      1. OpenAI (if OPENAI_API_KEY configured)
      2. Groq (if GROQ_API_KEY configured) as fallback
    """
    if exclude_providers is None:
        exclude_providers = []
        
    from utils.cost_tracker import load_custom_keys, LLMClientProxy
    custom_keys = load_custom_keys()
        
    provider = os.getenv("LLM_PROVIDER", "auto").lower()
    
    openai_key = custom_keys.get("OPENAI_API_KEY") or os.getenv("OPENAI_API_KEY", "").strip()
    groq_key = custom_keys.get("GROQ_API_KEY") or os.getenv("GROQ_API_KEY", "").strip()
    gemini_key = custom_keys.get("GEMINI_API_KEY") or os.getenv("GEMINI_API_KEY", "").strip()

    # ─── Priority 1: OpenAI ───
    if "openai" not in exclude_providers:
        if provider in ("openai", "auto") and openai_key:
            client = OpenAI(api_key=openai_key)
            model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
            print(f"[LLM CLIENT] SUCCESS: Initialized OpenAI client — model: {model}")
            return LLMClientProxy(client, "openai", model), model, "openai"

    # ─── Priority 2: Groq (Fallback) ───
    if "groq" not in exclude_providers:
        if provider in ("groq", "auto") and groq_key:
            from groq import Groq
            client = Groq(api_key=groq_key)
            model = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")
            print(f"[LLM CLIENT] SUCCESS: Initialized Groq client — model: {model}")
            return LLMClientProxy(client, "groq", model), model, "groq"

    # ─── Priority 3: Gemini (Fallback) ───
    if "gemini" not in exclude_providers:
        if provider in ("gemini", "auto") and gemini_key:
            client = OpenAI(
                api_key=gemini_key,
                base_url="https://generativelanguage.googleapis.com/v1beta/openai/"
            )
            model = os.getenv("GEMINI_MODEL", "gemini-1.5-flash")
            print(f"[LLM CLIENT] SUCCESS: Initialized Gemini client — model: {model}")
            return LLMClientProxy(client, "gemini", model), model, "gemini"

    # ─── Fallback: OpenAI with whatever key is available ───
    if "openai" not in exclude_providers and openai_key:
        client = OpenAI(api_key=openai_key)
        model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
        print(f"[LLM CLIENT] WARNING: Fallback to OpenAI client — model: {model}")
        return LLMClientProxy(client, "openai", model), model, "openai"

    # ─── Fallback: Gemini with whatever key is available ───
    if "gemini" not in exclude_providers and gemini_key:
        client = OpenAI(
            api_key=gemini_key,
            base_url="https://generativelanguage.googleapis.com/v1beta/openai/"
        )
        model = os.getenv("GEMINI_MODEL", "gemini-1.5-flash")
        print(f"[LLM CLIENT] WARNING: Fallback to Gemini client — model: {model}")
        return LLMClientProxy(client, "gemini", model), model, "gemini"

    raise ValueError(
        f"[LLM CLIENT] No LLM API key configured or all configured providers {exclude_providers} failed. "
        "Set OPENAI_API_KEY, GROQ_API_KEY, or GEMINI_API_KEY in .env"
    )
