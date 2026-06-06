/**
 * Progress Component - Display job progress
 */

import jobService from "../services/jobService.js";
import storageService from "../services/storageService.js";
import { showToast } from "../utils/ui.js";

export class ProgressComponent {
  constructor() {
    this.currentJobId = null;
    this.init();
  }

  init() {
    this.setupProgressDisplay();
    this.monitorJobs();
    this.setupCancelHandler();
  }

  setupCancelHandler() {
    const cancelBtn = document.getElementById("cancelUploadJobBtn");
    if (cancelBtn) {
      cancelBtn.addEventListener("click", async () => {
        if (!this.currentJobId) return;
        if (confirm("Bạn có chắc chắn muốn hủy tiến trình lồng tiếng này?")) {
          try {
            cancelBtn.disabled = true;
            cancelBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang hủy...';
            
            await jobService.cancelJob(this.currentJobId);
            showToast("Đã hủy tiến trình thành công", "info");

            setTimeout(() => {
              const uploadSection = document.getElementById("uploadSection");
              const progressSection = document.getElementById("progressSection");
              if (progressSection) progressSection.style.display = "none";
              if (uploadSection) uploadSection.style.display = "";

              cancelBtn.disabled = false;
              cancelBtn.innerHTML = '<i class="fas fa-ban" style="margin-right: 6px;"></i> Hủy tiến trình';
              this.currentJobId = null;
            }, 1000);
          } catch (e) {
            console.error("Failed to cancel upload job:", e);
            showToast("Lỗi khi hủy tiến trình lồng tiếng", "error");
            cancelBtn.disabled = false;
            cancelBtn.innerHTML = '<i class="fas fa-ban" style="margin-right: 6px;"></i> Hủy tiến trình';
          }
        }
      });
    }
  }

  setupProgressDisplay() {
    const progressSection = document.getElementById("progressSection");
    if (!progressSection) return;

    // Update progress UI when job updates
    setInterval(() => this.updateProgressUI(), 500);
  }

  monitorJobs() {
    setInterval(() => {
      const jobs = jobService.getAllJobs();
      jobs.forEach((job) => {
        if (job.status === "completed" || job.status === "error" || job.status === "cancelled") {
          storageService.updateInHistory(job.id, { status: job.status });
        }
      });
    }, 1000);
  }

  updateProgressUI() {
    if (!this.currentJobId) return;

    const job = jobService.getJob(this.currentJobId);
    if (!job) return;

    const progressBar = document.querySelector(".progress-fill");
    const progressText = document.querySelector(".progress-text");
    const statusBadge = document.querySelector(".progress-status");

    if (progressBar) {
      progressBar.style.width = `${job.progress}%`;
    }

    if (progressText) {
      progressText.textContent = `${job.progress}% • ${job.message}`;
    }

    if (statusBadge) {
      statusBadge.className = "progress-status";
      statusBadge.classList.add(`status-${job.status}`);

      const statusTexts = {
        processing: "Đang xử lý",
        completed: "Hoàn thành",
        error: "Lỗi",
      };
      statusBadge.textContent = statusTexts[job.status] || job.status;
    }
  }

  setActiveJob(jobId) {
    this.currentJobId = jobId;
    this.updateProgressUI();
  }

  showProgressModal(jobId) {
    this.setActiveJob(jobId);
    const modal = document.getElementById("progressModal");
    if (modal) {
      modal.style.display = "flex";
    }
  }

  hideProgressModal() {
    const modal = document.getElementById("progressModal");
    if (modal) {
      modal.style.display = "none";
    }
  }
}
