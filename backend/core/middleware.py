"""Middleware configuration"""
from fastapi.middleware.cors import CORSMiddleware
from fastapi import FastAPI
from config.settings import settings


def setup_middleware(app: FastAPI) -> None:
    """Configure all middleware for the app"""
    
    # CORS Middleware
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=settings.CORS_CREDENTIALS,
        allow_methods=settings.CORS_METHODS,
        allow_headers=settings.CORS_HEADERS,
    )
