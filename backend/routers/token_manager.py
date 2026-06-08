import os
import time
from datetime import datetime, timezone
from pathlib import Path
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import Any, Dict, Optional
import httpx
from dotenv import load_dotenv
from utils.cost_tracker import get_stats, save_custom_keys, reset_stats, load_custom_keys

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent
load_dotenv(PROJECT_DIR / ".env")
load_dotenv(BACKEND_DIR / ".env", override=True)

router = APIRouter(prefix="/api/token-manager", tags=["Token Management"])

class KeysUpdateRequest(BaseModel):
    OPENAI_API_KEY: Optional[str] = Field(default="", description="OpenAI API Key")
    OPENAI_ADMIN_KEY: Optional[str] = Field(default="", description="OpenAI Admin API Key for organization usage/costs")
    GROQ_API_KEY: Optional[str] = Field(default="", description="Groq API Key")
    GEMINI_API_KEY: Optional[str] = Field(default="", description="Gemini API Key")


def get_openai_admin_key() -> str:
    custom_keys = load_custom_keys()
    return str(custom_keys.get("OPENAI_ADMIN_KEY") or "").strip() or os.getenv("OPENAI_ADMIN_KEY", "").strip()


def month_range_utc() -> tuple[int, int]:
    now = datetime.now(timezone.utc)
    start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)
    if now.month == 12:
      end = datetime(now.year + 1, 1, 1, tzinfo=timezone.utc)
    else:
      end = datetime(now.year, now.month + 1, 1, tzinfo=timezone.utc)
    return int(start.timestamp()), min(int(end.timestamp()), int(time.time()))


async def fetch_openai_admin_page(client: httpx.AsyncClient, path: str, params: list[tuple[str, str | int]]) -> dict:
    url = f"https://api.openai.com/v1{path}"
    response = await client.get(url, params=params, timeout=30.0)
    if response.status_code == 401:
        raise HTTPException(status_code=401, detail="OPENAI_ADMIN_KEY is invalid or does not have organization usage access")
    if response.status_code == 403:
        raise HTTPException(status_code=403, detail="OPENAI_ADMIN_KEY does not have permission to read organization usage")
    response.raise_for_status()
    return response.json()


async def fetch_all_openai_admin_pages(client: httpx.AsyncClient, path: str, params: list[tuple[str, str | int]]) -> list[dict]:
    pages: list[dict] = []
    page: str | None = None
    while True:
        request_params = list(params)
        if page:
            request_params.append(("page", page))
        payload = await fetch_openai_admin_page(client, path, request_params)
        pages.append(payload)
        if not payload.get("has_more") or not payload.get("next_page"):
            break
        page = str(payload["next_page"])
    return pages


async def fetch_optional_openai_admin_pages(client: httpx.AsyncClient, path: str, params: list[tuple[str, str | int]]) -> list[dict]:
    try:
        return await fetch_all_openai_admin_pages(client, path, params)
    except httpx.HTTPStatusError as e:
        if e.response is not None and e.response.status_code == 404:
            return []
        if e.response is not None and e.response.status_code == 400 and any(key == "group_by" for key, _ in params):
            params_without_group_by = [(key, value) for key, value in params if key != "group_by"]
            return await fetch_all_openai_admin_pages(client, path, params_without_group_by)
        raise


def flatten_usage_results(pages: list[dict]) -> list[dict]:
    results: list[dict] = []
    for page_data in pages:
        for bucket in page_data.get("data", []):
            results.extend(bucket.get("results", []))
    return results


def usage_result_number(result: dict, key: str) -> int:
    return int(result.get(key) or 0)


def empty_endpoint_usage() -> Dict[str, Any]:
    return {
        "requests": 0,
        "input_tokens": 0,
        "output_tokens": 0,
        "cached_tokens": 0,
        "audio_input_tokens": 0,
        "audio_output_tokens": 0,
        "characters": 0,
        "images": 0,
        "seconds": 0,
        "usage_bytes": 0,
        "sessions": 0,
        "models": {},
    }


def summarize_usage_pages(pages: list[dict], model_token_fields: bool = True) -> Dict[str, Any]:
    summary = empty_endpoint_usage()
    for result in flatten_usage_results(pages):
        requests = usage_result_number(result, "num_model_requests")
        input_tokens = usage_result_number(result, "input_tokens")
        output_tokens = usage_result_number(result, "output_tokens")
        cached_tokens = usage_result_number(result, "input_cached_tokens")
        audio_input = usage_result_number(result, "input_audio_tokens")
        audio_output = usage_result_number(result, "output_audio_tokens")
        characters = usage_result_number(result, "characters")
        images = usage_result_number(result, "images")
        seconds = usage_result_number(result, "seconds")
        usage_bytes = usage_result_number(result, "usage_bytes")
        sessions = usage_result_number(result, "num_sessions")

        summary["requests"] += requests
        summary["input_tokens"] += input_tokens
        summary["output_tokens"] += output_tokens
        summary["cached_tokens"] += cached_tokens
        summary["audio_input_tokens"] += audio_input
        summary["audio_output_tokens"] += audio_output
        summary["characters"] += characters
        summary["images"] += images
        summary["seconds"] += seconds
        summary["usage_bytes"] += usage_bytes
        summary["sessions"] += sessions

        model = result.get("model") or "unknown"
        if model_token_fields and model != "unknown":
            model_bucket = summary["models"].setdefault(model, {
                "requests": 0,
                "input_tokens": 0,
                "output_tokens": 0,
                "characters": 0,
            })
            model_bucket["requests"] += requests
            model_bucket["input_tokens"] += input_tokens
            model_bucket["output_tokens"] += output_tokens
            model_bucket["characters"] += characters
    return summary

@router.get("/stats")
async def get_token_stats():
    """Retrieve usage stats, logs and configured API Key status"""
    try:
        # Load cost/token statistics
        usage = get_stats()
        
        # Check active status of keys from custom storage first, then environment
        custom_keys = load_custom_keys()
        openai_key = custom_keys.get("OPENAI_API_KEY") or os.getenv("OPENAI_API_KEY", "").strip()
        openai_admin_key = custom_keys.get("OPENAI_ADMIN_KEY") or os.getenv("OPENAI_ADMIN_KEY", "").strip()
        groq_key = custom_keys.get("GROQ_API_KEY") or os.getenv("GROQ_API_KEY", "").strip()
        gemini_key = custom_keys.get("GEMINI_API_KEY") or os.getenv("GEMINI_API_KEY", "").strip()
        
        # Partially mask the keys to display in front-end
        def mask_key(k: str) -> str:
            if not k:
                return ""
            if len(k) <= 8:
                return "********"
            return f"{k[:4]}...{k[-4:]}"

        return {
            "stats": usage,
            "keys_status": {
                "OPENAI_API_KEY": {
                    "is_configured": bool(openai_key),
                    "masked": mask_key(openai_key)
                },
                "OPENAI_ADMIN_KEY": {
                    "is_configured": bool(openai_admin_key),
                    "masked": mask_key(openai_admin_key)
                },
                "GROQ_API_KEY": {
                    "is_configured": bool(groq_key),
                    "masked": mask_key(groq_key)
                },
                "GEMINI_API_KEY": {
                    "is_configured": bool(gemini_key),
                    "masked": mask_key(gemini_key)
                }
            }
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch token stats: {str(e)}")

@router.post("/keys")
async def update_api_keys(req: KeysUpdateRequest):
    """Save updated API keys to custom settings storage"""
    try:
        keys_dict = {}
        if req.OPENAI_API_KEY is not None:
            keys_dict["OPENAI_API_KEY"] = req.OPENAI_API_KEY
        if req.OPENAI_ADMIN_KEY is not None:
            keys_dict["OPENAI_ADMIN_KEY"] = req.OPENAI_ADMIN_KEY
        if req.GROQ_API_KEY is not None:
            keys_dict["GROQ_API_KEY"] = req.GROQ_API_KEY
        if req.GEMINI_API_KEY is not None:
            keys_dict["GEMINI_API_KEY"] = req.GEMINI_API_KEY
            
        save_custom_keys(keys_dict)
        return {"status": "success", "message": "Khóa API đã được cập nhật thành công!"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save API keys: {str(e)}")


@router.get("/openai-official")
async def get_openai_official_usage(start_time: Optional[int] = None, end_time: Optional[int] = None):
    """Fetch official OpenAI organization costs and usage for reconciliation."""
    admin_key = get_openai_admin_key()
    if not admin_key:
        raise HTTPException(status_code=400, detail="OPENAI_ADMIN_KEY is not configured")

    if start_time is None or end_time is None:
        start_time, end_time = month_range_utc()

    headers = {
        "Authorization": f"Bearer {admin_key}",
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(headers=headers) as client:
            costs_total_pages = await fetch_all_openai_admin_pages(client, "/organization/costs", [
                ("start_time", start_time),
                ("end_time", end_time),
                ("bucket_width", "1d"),
                ("limit", 180),
            ])
            costs_line_item_pages = await fetch_all_openai_admin_pages(client, "/organization/costs", [
                ("start_time", start_time),
                ("end_time", end_time),
                ("bucket_width", "1d"),
                ("limit", 180),
                ("group_by", "line_item"),
            ])
            completion_pages = await fetch_all_openai_admin_pages(client, "/organization/usage/completions", [
                ("start_time", start_time),
                ("end_time", end_time),
                ("bucket_width", "1d"),
                ("limit", 31),
                ("group_by", "model"),
            ])
            speech_pages = await fetch_all_openai_admin_pages(client, "/organization/usage/audio_speeches", [
                ("start_time", start_time),
                ("end_time", end_time),
                ("bucket_width", "1d"),
                ("limit", 31),
                ("group_by", "model"),
            ])
            endpoint_pages = {
                "embeddings": await fetch_optional_openai_admin_pages(client, "/organization/usage/embeddings", [
                    ("start_time", start_time),
                    ("end_time", end_time),
                    ("bucket_width", "1d"),
                    ("limit", 31),
                    ("group_by", "model"),
                ]),
                "audio_transcriptions": await fetch_optional_openai_admin_pages(client, "/organization/usage/audio_transcriptions", [
                    ("start_time", start_time),
                    ("end_time", end_time),
                    ("bucket_width", "1d"),
                    ("limit", 31),
                    ("group_by", "model"),
                ]),
                "audio_translations": await fetch_optional_openai_admin_pages(client, "/organization/usage/audio_translations", [
                    ("start_time", start_time),
                    ("end_time", end_time),
                    ("bucket_width", "1d"),
                    ("limit", 31),
                    ("group_by", "model"),
                ]),
                "images": await fetch_optional_openai_admin_pages(client, "/organization/usage/images", [
                    ("start_time", start_time),
                    ("end_time", end_time),
                    ("bucket_width", "1d"),
                    ("limit", 31),
                    ("group_by", "model"),
                ]),
                "moderations": await fetch_optional_openai_admin_pages(client, "/organization/usage/moderations", [
                    ("start_time", start_time),
                    ("end_time", end_time),
                    ("bucket_width", "1d"),
                    ("limit", 31),
                    ("group_by", "model"),
                ]),
                "vector_stores": await fetch_optional_openai_admin_pages(client, "/organization/usage/vector_stores", [
                    ("start_time", start_time),
                    ("end_time", end_time),
                    ("bucket_width", "1d"),
                    ("limit", 31),
                ]),
                "code_interpreter_sessions": await fetch_optional_openai_admin_pages(client, "/organization/usage/code_interpreter_sessions", [
                    ("start_time", start_time),
                    ("end_time", end_time),
                    ("bucket_width", "1d"),
                    ("limit", 31),
                ]),
            }
    except HTTPException:
        raise
    except httpx.HTTPStatusError as e:
        detail = e.response.text[:500] if e.response is not None else str(e)
        raise HTTPException(status_code=e.response.status_code if e.response else 502, detail=f"OpenAI usage API error: {detail}")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to fetch OpenAI official usage: {str(e)}")

    total_cost_usd = 0.0
    daily_costs = []
    for page_data in costs_total_pages:
        for bucket in page_data.get("data", []):
            bucket_total = 0.0
            for result in bucket.get("results", []):
                amount = result.get("amount") or {}
                value = float(amount.get("value") or 0)
                total_cost_usd += value
                bucket_total += value
            daily_costs.append({
                "start_time": bucket.get("start_time"),
                "end_time": bucket.get("end_time"),
                "cost_usd": bucket_total,
            })

    line_items: Dict[str, float] = {}
    for page_data in costs_line_item_pages:
        for bucket in page_data.get("data", []):
            for result in bucket.get("results", []):
                amount = result.get("amount") or {}
                value = float(amount.get("value") or 0)
                line_item = result.get("line_item") or "Uncategorized"
                line_items[line_item] = line_items.get(line_item, 0.0) + value

    completion_usage = {
        "input_tokens": 0,
        "output_tokens": 0,
        "cached_tokens": 0,
        "audio_input_tokens": 0,
        "audio_output_tokens": 0,
        "total_tokens": 0,
        "requests": 0,
        "models": {},
    }
    for page_data in completion_pages:
        for bucket in page_data.get("data", []):
            for result in bucket.get("results", []):
                input_tokens = int(result.get("input_tokens") or 0)
                output_tokens = int(result.get("output_tokens") or 0)
                cached_tokens = int(result.get("input_cached_tokens") or 0)
                audio_input = int(result.get("input_audio_tokens") or 0)
                audio_output = int(result.get("output_audio_tokens") or 0)
                requests = int(result.get("num_model_requests") or 0)
                model = result.get("model") or "unknown"

                completion_usage["input_tokens"] += input_tokens
                completion_usage["output_tokens"] += output_tokens
                completion_usage["cached_tokens"] += cached_tokens
                completion_usage["audio_input_tokens"] += audio_input
                completion_usage["audio_output_tokens"] += audio_output
                completion_usage["requests"] += requests
                model_bucket = completion_usage["models"].setdefault(model, {"input_tokens": 0, "output_tokens": 0, "requests": 0})
                model_bucket["input_tokens"] += input_tokens
                model_bucket["output_tokens"] += output_tokens
                model_bucket["requests"] += requests
    completion_usage["total_tokens"] = (
        completion_usage["input_tokens"] +
        completion_usage["output_tokens"] +
        completion_usage["audio_input_tokens"] +
        completion_usage["audio_output_tokens"]
    )

    speech_usage = {
        "characters": 0,
        "requests": 0,
        "models": {},
    }
    for page_data in speech_pages:
        for bucket in page_data.get("data", []):
            for result in bucket.get("results", []):
                characters = int(result.get("characters") or 0)
                requests = int(result.get("num_model_requests") or 0)
                model = result.get("model") or "unknown"
                speech_usage["characters"] += characters
                speech_usage["requests"] += requests
                model_bucket = speech_usage["models"].setdefault(model, {"characters": 0, "requests": 0})
                model_bucket["characters"] += characters
                model_bucket["requests"] += requests

    other_usage = {
        name: summarize_usage_pages(pages)
        for name, pages in endpoint_pages.items()
    }
    endpoint_usage = {
        "completions": completion_usage,
        "audio_speeches": speech_usage,
        **other_usage,
    }
    total_requests = completion_usage["requests"] + speech_usage["requests"]
    total_tokens = completion_usage["total_tokens"]
    for usage in other_usage.values():
        total_requests += int(usage.get("requests") or 0)
        total_tokens += (
            int(usage.get("input_tokens") or 0) +
            int(usage.get("output_tokens") or 0) +
            int(usage.get("audio_input_tokens") or 0) +
            int(usage.get("audio_output_tokens") or 0)
        )

    return {
        "source": "openai_official",
        "start_time": start_time,
        "end_time": end_time,
        "cost_usd": total_cost_usd,
        "daily_costs": daily_costs,
        "line_items": line_items,
        "completions": completion_usage,
        "audio_speeches": speech_usage,
        "endpoint_usage": endpoint_usage,
        "total_requests": total_requests,
        "total_tokens": total_tokens,
        "docs": {
            "costs": "https://platform.openai.com/docs/api-reference/usage/costs",
            "completions": "https://platform.openai.com/docs/api-reference/usage/completions",
            "audio_speeches": "https://platform.openai.com/docs/api-reference/usage/audio_speeches",
        },
    }

@router.post("/reset")
async def reset_token_stats():
    """Clear usage history log and reset all counters"""
    try:
        reset_stats()
        return {"status": "success", "message": "Lịch sử chi phí AI đã được đặt lại thành công!"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to reset statistics: {str(e)}")
