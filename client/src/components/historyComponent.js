/**
 * History Component - Display job history
 */

import storageService from "../services/storageService.js";
import jobService from "../services/jobService.js";
import apiService from "../services/apiService.js";
import { showToast, showConfirmDialog } from "../utils/ui.js";

export class HistoryComponent {
  constructor() {
    this.historyData = [];
    this.init();
  }

  async init() {
    await this.loadHistoryFromServer();
    this.restoreRunningJobs();
    
    // Periodically reload history from server
    setInterval(() => this.loadHistoryFromServer(), 3000);
    
    // Periodically render to keep progress bar active
    setInterval(() => this.render(), 1000);
  }

  async loadHistoryFromServer() {
    try {
      this.historyData = await apiService.getHistory();
    } catch (err) {
      console.warn("Failed to load history from server:", err);
    }
  }

  restoreRunningJobs() {
    if (!this.historyData) return;
    this.historyData.forEach((item) => {
      if (item.status === "processing" || item.status === "pending") {
        const existingJob = jobService.getJob(item.id);
        if (!existingJob) {
          console.log("[HistoryComponent] Restoring tracking for job from server:", item.id);
          jobService.startJob({ job_id: item.id, status: item.status });
        }
      }
    });
  }

  render() {
    const historyList = document.getElementById("historyList");
    if (!historyList) return;

    const history = this.historyData || [];

    if (history.length === 0) {
      historyList.innerHTML =
        '<div class="history-empty">Chưa có dự án nào được tạo.</div>';
      return;
    }

    historyList.innerHTML = history
      .map((item) => {
        const job = jobService.getJob(item.id);
        const status = job?.status || item.status;
        const progress = job?.progress || 0;

        const statusIcon =
          {
            processing: "fa-spinner fa-spin",
            completed: "fa-check-circle",
            error: "fa-times-circle",
          }[status] || "fa-clock";

        const statusClass = `status-${status}`;

        return `
        <div class="history-item ${statusClass}" data-job-id="${item.id}">
          <div class="history-item-content">
            <div class="history-item-header">
              <i class="fas ${statusIcon}"></i>
              <span class="history-item-name">${item.name}</span>
              <span class="history-item-date">${item.date}</span>
            </div>
            <div class="history-item-progress">
              <div class="progress-bar-small">
                <div class="progress-fill-small" style="width: ${progress}%"></div>
              </div>
              <span class="progress-percent">${progress}%</span>
            </div>
          </div>
          <div class="history-item-actions">
            ${
              status === "completed"
                ? `
              <button class="history-btn download-btn" data-job-id="${item.id}" title="Tải xuống">
                <i class="fas fa-download"></i>
              </button>
            `
                : ""
            }
            ${
              status === "completed"
                ? `
              <button class="history-btn learn-btn" data-job-id="${item.id}" title="Tạo bài học">
                <i class="fas fa-book"></i>
              </button>
            `
                : ""
            }
            <button class="history-btn delete-btn" data-job-id="${item.id}" title="Xóa">
              <i class="fas fa-trash"></i>
            </button>
          </div>
        </div>
      `;
      })
      .join("");

    this.attachEventListeners();
  }

  attachEventListeners() {
    // Download buttons
    document.querySelectorAll(".download-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.downloadJob(btn.dataset.jobId);
      });
    });

    // Learn buttons
    document.querySelectorAll(".learn-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.generateLearning(btn.dataset.jobId);
      });
    });

    // Delete buttons
    document.querySelectorAll(".delete-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        showConfirmDialog(
          "Xóa dự án",
          "Bạn có chắc muốn xóa dự án này khỏi lịch sử?",
          () => this.deleteJob(btn.dataset.jobId),
        );
      });
    });

    // Item click to show progress
    document.querySelectorAll(".history-item").forEach((item) => {
      item.addEventListener("click", (e) => {
        if (!e.target.closest("button")) {
          this.showJobDetails(item.dataset.jobId);
        }
      });
    });
  }

  async downloadJob(jobId) {
    try {
      showToast("Đang chuẩn bị tải xuống...", "info");
      const response = await apiService.downloadResult(jobId);
      const blob = await response.blob();

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `dubbed_${jobId}.mp4`;
      link.click();
      window.URL.revokeObjectURL(url);

      showToast("Tải xuống thành công!", "success");
    } catch (error) {
      showToast("Lỗi tải xuống: " + error.message, "error");
    }
  }

  async generateLearning(jobId) {
    try {
      showToast("Đang tạo nội dung học tập...", "info");
      const content = await apiService.generateLearningContent(jobId);

      // Show learning modal
      this.showLearningContent(content);
      showToast("Tạo bài học thành công!", "success");
    } catch (error) {
      showToast("Lỗi tạo bài học: " + error.message, "error");
    }
  }

  showLearningContent(content) {
    const modal = document.getElementById("learningModal");
    if (modal) {
      // Populate modal with content
      const body = modal.querySelector(".modal-body");
      if (body) {
        body.innerHTML = `
          <h3>Tóm tắt bài học</h3>
          <p>${content.summary}</p>
          
          <h3>Điểm cần ôn tập</h3>
          <ul>
            ${content.review_points.map((p) => `<li>${p}</li>`).join("")}
          </ul>
          
          <h3>Những điều nổi bật</h3>
          <ul>
            ${content.highlights.map((h) => `<li>${h}</li>`).join("")}
          </ul>
          
          <h3>Thuật ngữ IT</h3>
          <table>
            ${content.it_terms
              .map(
                (t) => `
              <tr>
                <td><strong>${t.term}</strong></td>
                <td>${t.definition}</td>
              </tr>
            `,
              )
              .join("")}
          </table>
        `;
      }
      modal.style.display = "flex";
    }
  }

  async deleteJob(jobId) {
    try {
      await apiService.deleteJob(jobId);
      jobService.deleteJob(jobId);
      this.historyData = this.historyData.filter(item => item.id !== jobId);
      this.render();
      showToast("Dự án đã được xóa thành công", "success");
    } catch (err) {
      showToast("Lỗi khi xóa dự án: " + err.message, "error");
    }
  }

  showJobDetails(jobId) {
    const job = jobService.getJob(jobId) || this.historyData.find(item => item.id === jobId);
    if (job) {
      const message = job.message || (job.status === "completed" ? "Đã hoàn thành" : "Đang xử lý");
      const progress = job.progress !== undefined ? job.progress : (job.status === "completed" ? 100 : 0);
      showToast(`${message} (${progress}%)`, "info");
    }
  }
}
