/**
 * Progress Component - Display job progress and show final results
 */

import jobService from "../services/jobService.js";
import storageService from "../services/storageService.js";
import apiService from "../services/apiService.js";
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

    if (job.status === "completed") {
      const jobId = this.currentJobId;
      this.currentJobId = null;
      this.showResult(jobId);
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

  async showResult(jobId) {
    const url = `${apiService.baseUrl}/api/download/${jobId}`;

    try {
      const status = await apiService.getStatus(jobId);
      const audioContainer = document.getElementById("audioContainer");
      const videoContainer = document.getElementById("videoContainer");
      const resultTitle = document.getElementById("resultTitle");
      const downloadBtn = document.getElementById("downloadBtn");
      const newJobBtn = document.getElementById("newJobBtn");
      const resultSection = document.getElementById("resultSection");
      const progressSection = document.getElementById("progressSection");
      const resultChangeVoiceBtn = document.getElementById("resultChangeVoiceBtn");

      if (status.audio_only) {
        if (audioContainer) audioContainer.style.display = "block";
        if (videoContainer) videoContainer.style.display = "none";
        if (resultTitle) {
          resultTitle.innerHTML = '<i class="fas fa-volume-up"></i> Âm thanh đã lồng tiếng Việt';
        }
        if (downloadBtn) {
          downloadBtn.innerHTML = '<i class="fas fa-download"></i> Tải audio';
        }
        const resultAudio = document.getElementById("resultAudio");
        if (resultAudio) resultAudio.src = url;
      } else {
        if (audioContainer) audioContainer.style.display = "none";
        if (videoContainer) videoContainer.style.display = "block";
        if (resultTitle) {
          resultTitle.innerHTML = '<i class="fas fa-play-circle"></i> Video đã lồng tiếng Việt';
        }
        if (downloadBtn) {
          downloadBtn.innerHTML = '<i class="fas fa-download"></i> Tải video';
        }
        const resultVideo = document.getElementById("resultVideo");
        if (resultVideo) {
          resultVideo.src = url;
        }
      }

      if (progressSection) progressSection.style.display = "none";
      if (resultSection) resultSection.style.display = "block";

      if (downloadBtn) {
        downloadBtn.onclick = () => window.open(url, "_blank");
      }
      if (newJobBtn) {
        newJobBtn.onclick = () => location.reload();
      }

      if (resultChangeVoiceBtn) {
        resultChangeVoiceBtn.onclick = () => this.promptChangeVoice(jobId, status.name || "Dự án lồng tiếng");
      }
    } catch (err) {
      console.error("Error showing result:", err);
      showToast("Lỗi hiển thị kết quả: " + err.message, "error");
    }
  }

  async promptChangeVoice(jobId, title) {
    this.promptTtsEngine(title).then(async (res) => {
      if (res && res.engine) {
        try {
          showToast("Đang chuẩn bị chuyển đổi giọng đọc...", "info");
          await apiService.changeVoice(jobId, res.engine, res.voice);
          
          // Hide result section, show progress section
          const resultSection = document.getElementById("resultSection");
          const progressSection = document.getElementById("progressSection");
          if (resultSection) resultSection.style.display = "none";
          if (progressSection) progressSection.style.display = "";

          // Clear old local job tracking if any
          jobService.deleteJob(jobId);
          
          // Start tracking progress again
          await jobService.startJob({ job_id: jobId, status: "pending" });
          this.setActiveJob(jobId);
          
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
