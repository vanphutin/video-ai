"""Progress tracking manager for job status and SSE broadcasts"""
import asyncio
from typing import Dict, AsyncGenerator, Union
from config.enums import JobStatus


class ProgressManager:
    """
    Manage job progress and SSE broadcasts.
    
    Tracks progress for each job and broadcasts updates to all subscribers.
    Automatically stops broadcasting when job reaches 'completed' or 'error' status.
    """

    def __init__(self):
        self._jobs: Dict[str, Dict] = {}  # job_id -> progress data
        self._subscribers: Dict[str, list] = {}  # job_id -> list of queues
        self._tasks: Dict[str, asyncio.Task] = {}  # job_id -> asyncio Task
        self._redirects: Dict[str, str] = {}  # duplicate_job_id -> active_job_id
        self._logs: Dict[str, list] = {}  # job_id -> list of log strings

    def register_task(self, job_id: str, task: asyncio.Task):
        """Register an asyncio Task for a job to allow cancellation"""
        self._tasks[job_id] = task

    def unregister_task(self, job_id: str):
        """Unregister an asyncio Task for a job"""
        self._tasks.pop(job_id, None)

    def register_redirect(self, duplicate_id: str, active_id: str):
        """Register a duplicate job to redirect to an active job"""
        self._redirects[duplicate_id] = active_id

    async def update(
        self,
        job_id: str,
        percent: int,
        message: str,
        status: Union[JobStatus, str] = JobStatus.PROCESSING
    ):
        """
        Update job progress and broadcast to all subscribers.
        
        Args:
            job_id: Job identifier
            percent: Progress percentage (0-100)
            message: Progress message
            status: Job status (from JobStatus enum or string)
        """
        # Convert enum to string if needed
        if isinstance(status, JobStatus):
            status = status.value

        from datetime import datetime
        timestamp = datetime.now().strftime("%H:%M:%S")
        log_entry = f"[{timestamp}] [{status.upper()}] {message}"

        if job_id not in self._logs:
            self._logs[job_id] = []
        
        if not self._logs[job_id] or self._logs[job_id][-1] != log_entry:
            self._logs[job_id].append(log_entry)
            if len(self._logs[job_id]) > 200:
                self._logs[job_id] = self._logs[job_id][-200:]

        data = {
            "job_id": job_id,
            "percent": percent,
            "message": message,
            "status": status,
            "logs": list(self._logs[job_id])
        }

        # Store latest status
        import logging
        logger = logging.getLogger("video-sub-ai")
        logger.debug(f"[ProgressManager update] instance={id(self)} job_id={job_id} percent={percent} status={status}")
        self._jobs[job_id] = data

        # Persist to SQLite asynchronously to prevent blocking event loop
        def db_persist():
            from core.database import get_db_connection
            try:
                with get_db_connection() as conn:
                    cursor = conn.cursor()
                    cursor.execute("""
                        UPDATE jobs 
                        SET status = ?, percent = ?, message = ?, updated_at = CURRENT_TIMESTAMP
                        WHERE id = ?
                    """, (status, percent, message, job_id))
                    conn.commit()
            except Exception as ex:
                logger.error(f"Failed to persist progress for job {job_id} to DB: {ex}")

        await asyncio.to_thread(db_persist)

        # Broadcast to all subscribers
        if job_id in self._subscribers:
            for queue in self._subscribers[job_id]:
                await queue.put(data)

        # Also broadcast to redirected duplicate jobs
        for dup_id, target_id in list(self._redirects.items()):
            if target_id == job_id:
                if dup_id not in self._logs:
                    self._logs[dup_id] = []
                dup_log_entry = f"[{timestamp}] [{status.upper()}] {message}"
                if not self._logs[dup_id] or self._logs[dup_id][-1] != dup_log_entry:
                    self._logs[dup_id].append(dup_log_entry)

                dup_data = {
                    "job_id": dup_id,
                    "percent": percent,
                    "message": message,
                    "status": status,
                    "logs": list(self._logs[dup_id])
                }
                self._jobs[dup_id] = dup_data
                
                def db_persist_dup():
                    from core.database import get_db_connection
                    try:
                        with get_db_connection() as conn:
                            cursor = conn.cursor()
                            cursor.execute("""
                                UPDATE jobs 
                                SET status = ?, percent = ?, message = ?, updated_at = CURRENT_TIMESTAMP
                                WHERE id = ?
                            """, (status, percent, message, dup_id))
                            conn.commit()
                    except Exception as ex:
                        logger.error(f"Failed to persist duplicate progress for job {dup_id} to DB: {ex}")
                
                await asyncio.to_thread(db_persist_dup)

                if dup_id in self._subscribers:
                    for queue in self._subscribers[dup_id]:
                        await queue.put(dup_data)

    async def subscribe(self, job_id: str) -> AsyncGenerator[Dict, None]:
        """
        Subscribe to progress updates for a job.
        
        Yields progress updates until job completes or errors.
        
        Args:
            job_id: Job identifier
            
        Yields:
            Progress data dictionaries
        """
        queue = asyncio.Queue()

        if job_id not in self._subscribers:
            self._subscribers[job_id] = []

        self._subscribers[job_id].append(queue)

        try:
            while True:
                data = await queue.get()
                yield data

                # Stop when job reaches terminal state
                if data.get("status") in [JobStatus.COMPLETED.value, JobStatus.ERROR.value, JobStatus.CANCELLED.value, "completed", "error", "cancelled"]:
                    break
        finally:
            # Cleanup subscriber
            if job_id in self._subscribers:
                self._subscribers[job_id].remove(queue)

    async def cancel(self, job_id: str):
        """
        Cancel a running job.
        """
        import logging
        logger = logging.getLogger("video-sub-ai")
        
        # If this is a redirected job, just clean it up without cancelling the main task
        target_id = self._redirects.get(job_id)
        if target_id:
            logger.info(f"Cancelling redirected job {job_id} linked to {target_id}")
            self._redirects.pop(job_id, None)
            await self.update(job_id, 0, "Tiến trình đã bị hủy bởi người dùng", status=JobStatus.CANCELLED)
            return
            
        task = self._tasks.get(job_id)
        if task and not task.done():
            logger.info(f"Cancelling asyncio Task for job {job_id}")
            task.cancel()
        else:
            logger.debug(f"No active asyncio Task found to cancel for job {job_id}")

        await self.update(job_id, 0, "Tiến trình đã bị hủy bởi người dùng", status=JobStatus.CANCELLED)

    def get_status(self, job_id: str) -> Dict:
        """
        Get current status of a job.
        
        Args:
            job_id: Job identifier
            
        Returns:
            Progress data dictionary or None if job not found
        """
        import logging
        logger = logging.getLogger("video-sub-ai")
        logger.debug(f"[ProgressManager get_status] instance={id(self)} job_id={job_id} keys={list(self._jobs.keys())}")
        return self._jobs.get(job_id)


# Shared singleton instance
progress_manager = ProgressManager()

