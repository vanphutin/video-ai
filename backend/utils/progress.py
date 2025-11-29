import asyncio
from typing import Dict, AsyncGenerator

class ProgressManager:
    """Manage job progress and SSE broadcasts"""

    def __init__(self):
        self._jobs: Dict[str, Dict] = {}
        self._subscribers: Dict[str, list] = {}

    async def update(self, job_id: str, percent: int, message: str, status: str = "processing"):
        data = {
            "job_id": job_id,
            "percent": percent,
            "message": message,
            "status": status
        }

        self._jobs[job_id] = data

        if job_id in self._subscribers:
            for queue in self._subscribers[job_id]:
                await queue.put(data)

    async def subscribe(self, job_id: str) -> AsyncGenerator[Dict, None]:
        queue = asyncio.Queue()

        if job_id not in self._subscribers:
            self._subscribers[job_id] = []

        self._subscribers[job_id].append(queue)

        try:
            while True:
                data = await queue.get()
                yield data

                if data.get("status") in ["completed", "error"]:
                    break
        finally:
            self._subscribers[job_id].remove(queue)

    def get_status(self, job_id: str) -> Dict:
        return self._jobs.get(job_id)
