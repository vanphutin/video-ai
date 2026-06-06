"""Health check router"""
from fastapi import APIRouter

router = APIRouter(tags=["health"])


@router.get("/", name="Root")
async def root():
    """Health check endpoint"""
    return {"message": "Video Dubbing API - Ready"}


@router.get("/health", name="Health Check")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy"}
