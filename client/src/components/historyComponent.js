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
            ${
              status === "completed"
                ? `
              <button class="history-btn change-voice-btn" data-job-id="${item.id}" title="Đổi giọng đọc">
                <i class="fas fa-microphone"></i>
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

    // Change Voice buttons
    document.querySelectorAll(".change-voice-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.promptChangeVoice(btn.dataset.jobId);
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

  promptChangeVoice(jobId) {
    const job = this.historyData.find(item => item.id === jobId);
    const title = job ? job.name : "Dự án lồng tiếng";
    this.promptTtsEngine(title).then(async (res) => {
      if (res && res.engine) {
        try {
          showToast("Đang chuẩn bị chuyển đổi giọng đọc...", "info");
          await apiService.changeVoice(jobId, res.engine, res.voice);
          
          // Clear old local job tracking if any
          jobService.deleteJob(jobId);
          
          // Start tracking progress again
          await jobService.startJob({ job_id: jobId, status: "pending" });
          
          // Force immediate re-fetch and re-render
          await this.loadHistoryFromServer();
          this.render();
          
          showToast("Đã bắt đầu chuyển đổi giọng đọc!", "success");
        } catch (error) {
          showToast("Lỗi chuyển đổi giọng đọc: " + error.message, "error");
        }
      }
    });
  }

  promptTtsEngine(lessonName) {
    return new Promise((resolve) => {
      const modal = document.getElementById("ttsChoiceModal");
      const closeBtn = document.getElementById("closeTtsChoiceModalBtn");
      const cancelBtn = document.getElementById("cancelTtsChoiceBtn");
      const confirmBtn = document.getElementById("confirmTtsChoiceBtn");
      const voiceSelect = document.getElementById("modalTtsVoiceSelect");
      const radios = document.querySelectorAll('#ttsChoiceModal input[name="ttsEngineRadio"]');
      const lessonNameEl = document.getElementById("ttsModalLessonName");
      const summaryTextEl = document.getElementById("ttsModalSummaryText");

      if (!modal || !confirmBtn) {
        resolve({ engine: "edge", voice: null });
        return;
      }

      // Display lesson name in modal
      if (lessonNameEl) {
        lessonNameEl.textContent = lessonName || "—";
        lessonNameEl.title = lessonName || "";
      }

      const ENGINE_LABELS = {
        edge: "Edge TTS (Miễn phí & Ổn định)",
        azure: "Azure TTS (Tính phí AI - Chất lượng cao)",
        openai: "OpenAI TTS (Tính phí AI)"
      };

      const TTS_VOICES = {
        edge: [
          { value: "vi-VN-HoaiMyNeural", label: "Hoài My (Nữ Việt Nam)" },
          { value: "vi-VN-NamMinhNeural", label: "Nam Minh (Nam Việt Nam)" },
          { value: "en-US-EmmaNeural", label: "Emma (Nữ Tiếng Anh)" },
          { value: "en-US-BrianNeural", label: "Brian (Nam Tiếng Anh)" }
        ],
        azure: [
          { value: "vi-VN-HoaiMyNeural", label: "Hoài My (Nữ Việt Nam)" },
          { value: "vi-VN-NamMinhNeural", label: "Nam Minh (Nam Việt Nam)" },
          { value: "en-US-EmmaNeural", label: "Emma (Nữ Tiếng Anh)" },
          { value: "en-US-BrianNeural", label: "Brian (Nam Tiếng Anh)" }
        ],
        openai: [
          { value: "alloy", label: "Alloy (Trung tính)" },
          { value: "echo", label: "Echo (Trầm ấm)" },
          { value: "fable", label: "Fable (Mạnh mẽ)" },
          { value: "onyx", label: "Onyx (Ấm áp)" },
          { value: "nova", label: "Nova (Năng động)" },
          { value: "shimmer", label: "Shimmer (Trong trẻo)" }
        ]
      };

      const populateModalVoices = (engine) => {
        if (!voiceSelect) return;
        voiceSelect.innerHTML = "";
        const list = TTS_VOICES[engine] || [];
        list.forEach(v => {
          const opt = document.createElement("option");
          opt.value = v.value;
          opt.textContent = v.label;
          voiceSelect.appendChild(opt);
        });
      };

      const updateSummary = () => {
        if (!summaryTextEl) return;
        let engineVal = "edge";
        for (const radio of radios) {
          if (radio.checked) { engineVal = radio.value; break; }
        }
        const voiceLabel = voiceSelect?.options[voiceSelect.selectedIndex]?.text || "Mặc định";
        summaryTextEl.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:4px;">
            <span>🎙️ Engine: <b>${ENGINE_LABELS[engineVal] || engineVal}</b></span>
            <span>🗣️ Giọng đọc: <b>${voiceLabel}</b></span>
          </div>
        `;
      };

      modal.style.display = "flex";

      let initialEngine = "edge";
      for (const radio of radios) {
        if (radio.checked) {
          initialEngine = radio.value;
          break;
        }
      }
      populateModalVoices(initialEngine);
      updateSummary();

      const onRadioChange = (e) => {
        populateModalVoices(e.target.value);
        updateSummary();
      };

      const onVoiceChange = () => {
        updateSummary();
      };

      radios.forEach(radio => {
        radio.addEventListener("change", onRadioChange);
      });

      if (voiceSelect) {
        voiceSelect.addEventListener("change", onVoiceChange);
      }

      const cleanup = () => {
        closeBtn.removeEventListener("click", onCancel);
        cancelBtn.removeEventListener("click", onCancel);
        confirmBtn.removeEventListener("click", onConfirm);
        radios.forEach(radio => {
          radio.removeEventListener("change", onRadioChange);
        });
        if (voiceSelect) {
          voiceSelect.removeEventListener("change", onVoiceChange);
        }
        modal.style.display = "none";
      };

      const onCancel = () => {
        cleanup();
        resolve(null);
      };

      const onConfirm = () => {
        let selected = "edge";
        for (const radio of radios) {
          if (radio.checked) {
            selected = radio.value;
            break;
          }
        }
        const selectedVoice = voiceSelect ? voiceSelect.value : null;
        cleanup();
        resolve({ engine: selected, voice: selectedVoice });
      };

      closeBtn.addEventListener("click", onCancel);
      cancelBtn.addEventListener("click", onCancel);
      confirmBtn.addEventListener("click", onConfirm);
    });
  }
}
