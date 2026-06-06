import os
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import Dict, Optional
from utils.cost_tracker import get_stats, save_custom_keys, reset_stats

router = APIRouter(prefix="/api/token-manager", tags=["Token Management"])

class KeysUpdateRequest(BaseModel):
    OPENAI_API_KEY: Optional[str] = Field(default="", description="OpenAI API Key")
    GROQ_API_KEY: Optional[str] = Field(default="", description="Groq API Key")
    GEMINI_API_KEY: Optional[str] = Field(default="", description="Gemini API Key")

@router.get("/stats")
async def get_token_stats():
    """Retrieve usage stats, logs and configured API Key status"""
    try:
        # Load cost/token statistics
        usage = get_stats()
        
        # Check active status of keys in environment
        openai_key = os.getenv("OPENAI_API_KEY", "").strip()
        groq_key = os.getenv("GROQ_API_KEY", "").strip()
        gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
        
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
        if req.GROQ_API_KEY is not None:
            keys_dict["GROQ_API_KEY"] = req.GROQ_API_KEY
        if req.GEMINI_API_KEY is not None:
            keys_dict["GEMINI_API_KEY"] = req.GEMINI_API_KEY
            
        save_custom_keys(keys_dict)
        return {"status": "success", "message": "Khóa API đã được cập nhật thành công!"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save API keys: {str(e)}")

@router.post("/reset")
async def reset_token_stats():
    """Clear usage history log and reset all counters"""
    try:
        reset_stats()
        return {"status": "success", "message": "Lịch sử chi phí AI đã được đặt lại thành công!"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to reset statistics: {str(e)}")
