import asyncio
import random
import logging
from functools import wraps

logger = logging.getLogger("video-sub-ai")

def retry_with_backoff(retries=3, backoff_in_seconds=1):
    """
    Decorator to retry an async function with exponential backoff.
    
    Args:
        retries: Maximum number of retries.
        backoff_in_seconds: Initial backoff delay in seconds.
    """
    def decorator(func):
        @wraps(func)
        async def wrapper(*args, **kwargs):
            x = 0
            while True:
                try:
                    return await func(*args, **kwargs)
                except Exception as e:
                    if x >= retries:
                        logger.error(f"[RETRY] Function {func.__name__} failed after {retries} retries: {e}", exc_info=True)
                        raise e
                    sleep_time = (backoff_in_seconds * (2 ** x) + random.uniform(0.1, 1.0))
                    logger.warning(f"[RETRY] Error in {func.__name__}: {e}. Retrying in {sleep_time:.2f} seconds (Attempt {x + 1}/{retries})...")
                    await asyncio.sleep(sleep_time)
                    x += 1
        return wrapper
    return decorator
