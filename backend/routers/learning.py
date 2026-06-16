"""Learning router"""
import json
from pathlib import Path
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from config.constants import TEMP_DIR
from core.exceptions import JobNotFoundException, JobNotCompletedException
from repositories.job_repository import JobRepository
from services.learning_ai import generate_learning_content
from services.learning_modules_ai import (
    generate_quiz_for_job,
    generate_practice_for_job,
    evaluate_practice_response,
    generate_scenario_lab,
    evaluate_lab_response,
    get_lab_hint_progressive,
    build_lab_cache_key,
    LAB_PROMPT_VERSION,
)
from utils.progress import progress_manager
from utils.logger import logger

router = APIRouter(prefix="/api", tags=["learning"])

# Dependencies
job_repository = JobRepository(TEMP_DIR)


# Pydantic schemas for requests
class EvaluateRequest(BaseModel):
    question: str
    expected_answer: str
    user_input: str


class LabGenerateRequest(BaseModel):
    job_ids: List[str]


class LabEvaluateRequest(BaseModel):
    instruction: str
    expected_answer: str
    user_input: str
    alternative_approaches: Optional[List[str]] = None
    attempt_count: int = 1


class LabHintRequest(BaseModel):
    instruction: str
    expected_answer: str
    hint: str
    attempt_count: int = 1


@router.get("/learn/{job_id}", name="Generate Learning Content")
async def learn_from_video(job_id: str):
    """
    Generate learning content from a processed video.
    """
    try:
        logger.info(f"Generating learning content for job {job_id}")
        
        status = progress_manager.get_status(job_id)
        if not status:
            metadata = job_repository.load_metadata(job_id)
            if metadata:
                status = {
                    "job_id": job_id,
                    "percent": 100,
                    "message": "Completed",
                    "status": "completed",
                    "audio_only": metadata.audio_only
                }
            else:
                raise JobNotFoundException(job_id)
        
        if status.get("status") != "completed":
            raise JobNotCompletedException(job_id)

        data = await generate_learning_content(job_id)
        logger.info(f"Learning content generated for job {job_id}")
        return data
    except Exception as e:
        logger.error(f"Learn API error for job {job_id}: {e}", exc_info=True)
        return JSONResponse({"error": "Internal server error"}, status_code=500)


@router.get("/learn/{job_id}/quiz", name="Get Quiz for Lesson")
async def get_lesson_quiz(job_id: str, difficulty: str = Query("medium", pattern="^(basic|medium|advanced)$")):
    """Get or generate the multiple choice quiz for a lesson at a specific difficulty"""
    try:
        # Cache file includes difficulty level
        quiz_filename = f"quiz_{difficulty}.json"
        quiz_path = TEMP_DIR / job_id / quiz_filename
        if quiz_path.exists():
            with open(quiz_path, "r", encoding="utf-8") as f:
                return json.load(f)

        quiz_data = await generate_quiz_for_job(job_id, difficulty)
        # Cache to disk
        TEMP_DIR.mkdir(exist_ok=True)
        (TEMP_DIR / job_id).mkdir(exist_ok=True)
        with open(quiz_path, "w", encoding="utf-8") as f:
            json.dump(quiz_data, f, ensure_ascii=False, indent=2)

        return quiz_data
    except Exception as e:
        logger.error(f"Failed to generate quiz for job {job_id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/learn/{job_id}/practice", name="Get Practice Tasks")
async def get_lesson_practice(job_id: str, difficulty: str = Query("medium", pattern="^(basic|medium|advanced)$")):
    """Get or generate coding/terminal practice tasks for a lesson at a specific difficulty"""
    try:
        practice_filename = f"practice_{difficulty}.json"
        practice_path = TEMP_DIR / job_id / practice_filename
        if practice_path.exists():
            with open(practice_path, "r", encoding="utf-8") as f:
                return json.load(f)

        practice_data = await generate_practice_for_job(job_id, difficulty)
        TEMP_DIR.mkdir(exist_ok=True)
        (TEMP_DIR / job_id).mkdir(exist_ok=True)
        with open(practice_path, "w", encoding="utf-8") as f:
            json.dump(practice_data, f, ensure_ascii=False, indent=2)

        return practice_data
    except Exception as e:
        logger.error(f"Failed to generate practice for job {job_id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/learn/practice/evaluate", name="Evaluate Practice Response")
async def evaluate_practice(req: EvaluateRequest):
    """Semantically evaluate a terminal practice response (with hybrid pre-check)"""
    try:
        res = await evaluate_practice_response(req.question, req.expected_answer, req.user_input)
        return res
    except Exception as e:
        logger.error(f"Failed to evaluate practice response: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/learn/lab/generate", name="Generate Cohesive Scenario Lab")
async def generate_lab(req: LabGenerateRequest):
    """Generate a multi-step simulation lab based on completed jobs"""
    try:
        if not req.job_ids:
            raise HTTPException(status_code=400, detail="job_ids list cannot be empty")

        cache_key = build_lab_cache_key(req.job_ids)

        labs_dir = TEMP_DIR / "labs"
        labs_dir.mkdir(exist_ok=True)
        lab_path = labs_dir / f"{cache_key}.json"

        if lab_path.exists():
            with open(lab_path, "r", encoding="utf-8") as f:
                cached = json.load(f)
            if cached.get("metadata", {}).get("prompt_version") == LAB_PROMPT_VERSION:
                return cached

        lab_data = await generate_scenario_lab(req.job_ids)
        with open(lab_path, "w", encoding="utf-8") as f:
            json.dump(lab_data, f, ensure_ascii=False, indent=2)

        return lab_data
    except Exception as e:
        logger.error(f"Failed to generate scenario lab: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/learn/lab/evaluate", name="Evaluate Lab Step Response")
async def evaluate_lab_step(req: LabEvaluateRequest):
    """Semantically evaluate a step response in a scenario lab with mentor feedback"""
    try:
        res = await evaluate_lab_response(
            req.instruction,
            req.expected_answer,
            req.user_input,
            alternative_approaches=req.alternative_approaches,
            attempt_count=req.attempt_count,
        )
        return res
    except Exception as e:
        logger.error(f"Failed to evaluate lab step response: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/learn/lab/hint", name="Get Progressive Lab Hint")
async def get_lab_hint(req: LabHintRequest):
    """Get progressively more specific hints for a lab step"""
    try:
        res = await get_lab_hint_progressive(
            req.instruction,
            req.expected_answer,
            req.hint,
            attempt_count=req.attempt_count,
        )
        return res
    except Exception as e:
        logger.error(f"Failed to get lab hint: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))
