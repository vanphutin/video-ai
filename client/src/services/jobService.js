/**
 * Job Service - Manage job lifecycle
 */

import apiService from "./apiService.js";

class JobService {
  constructor() {
    this.jobs = new Map();
  }

  /**
   * Create new job with SSE subscription
   */
  async startJob(jobData) {
    const { job_id, status } = jobData;

    // Store job
    this.jobs.set(job_id, {
      id: job_id,
      status: status,
      progress: 0,
      message: "Đang khởi tạo...",
      startTime: new Date(),
      eventSource: null,
    });

    // Subscribe to progress
    this.subscribeToProgress(job_id);

    return this.jobs.get(job_id);
  }

  /**
   * Subscribe to job progress via SSE
   */
  subscribeToProgress(jobId) {
    const eventSource = apiService.subscribeToProgress(jobId);
    const job = this.jobs.get(jobId);

    if (job) {
      job.eventSource = eventSource;
    }

    eventSource.onmessage = (event) => {
      const data = JSON.parse(event.data);
      this.updateJob(jobId, data);
    };

    eventSource.onerror = (error) => {
      console.error(`Progress stream error for job ${jobId}:`, error);
      eventSource.close();
      if (job) {
        job.eventSource = null;
      }
    };

    return eventSource;
  }

  /**
   * Update job with new data
   */
  updateJob(jobId, data) {
    const job = this.jobs.get(jobId);
    if (job) {
      job.status = data.status;
      job.progress = data.percent;
      job.message = data.message;

      // Close SSE when complete, error, or cancelled
      if (data.status === "completed" || data.status === "error" || data.status === "cancelled") {
        if (job.eventSource) {
          job.eventSource.close();
          job.eventSource = null;
        }
      }
    }
  }

  /**
   * Get job by ID
   */
  getJob(jobId) {
    return this.jobs.get(jobId);
  }

  /**
   * Get all jobs
   */
  getAllJobs() {
    return Array.from(this.jobs.values());
  }

  /**
   * Delete job
   */
  deleteJob(jobId) {
    const job = this.jobs.get(jobId);
    if (job && job.eventSource) {
      job.eventSource.close();
    }
    this.jobs.delete(jobId);
  }

  /**
   * Cancel job
   */
  async cancelJob(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) return;

    try {
      const data = await apiService.request(`/api/cancel/${jobId}`, {
        method: "POST"
      });
      
      this.updateJob(jobId, {
        status: "cancelled",
        percent: 0,
        message: "Tiến trình đã bị hủy bởi người dùng"
      });

      return data;
    } catch (error) {
      console.error(`Failed to cancel job ${jobId}:`, error);
      throw error;
    }
  }

  /**
   * Clear all jobs
   */
  clearAll() {
    this.jobs.forEach((job) => {
      if (job.eventSource) {
        job.eventSource.close();
      }
    });
    this.jobs.clear();
  }
}

export default new JobService();
