/**
 * Upload Component - Handle file upload UI
 */

import apiService from "../services/apiService.js";
import jobService from "../services/jobService.js";
import storageService from "../services/storageService.js";
import { showToast, validateFile, formatFileSize } from "../utils/ui.js";
import { showJobConfirmation, getEngineLabel, getVoiceLabel } from "../utils/confirmModal.js";
import CONFIG from "../config/index.js";
import queueService from "../services/queueService.js";

export class UploadComponent {
  constructor() {
    this.videoFile = null;
    this.srtFile = null;
    this.audioOnly = false;
    this.init();
  }

  init() {
    this.setupUploadAreas();
    this.setupTabs();
    this.setupSubmitButton();
  }

  setupUploadAreas() {
    // Video upload
    const videoUpload = document.getElementById("videoUpload");
    const videoInput = document.getElementById("videoInput");

    if (videoUpload) {
      videoUpload.addEventListener("click", () => videoInput?.click());
      videoUpload.addEventListener("dragover", (e) => {
        e.preventDefault();
        videoUpload.classList.add("drag-over");
      });
      videoUpload.addEventListener("dragleave", () => {
        videoUpload.classList.remove("drag-over");
      });
      videoUpload.addEventListener("drop", (e) => {
        e.preventDefault();
        videoUpload.classList.remove("drag-over");
        this.handleVideoSelect(e.dataTransfer.files);
      });
    }

    if (videoInput) {
      videoInput.addEventListener("change", (e) =>
        this.handleVideoSelect(e.target.files),
      );
    }

    // SRT upload
    const srtUpload = document.getElementById("srtUpload");
    const srtInput = document.getElementById("srtInput");

    if (srtUpload) {
      srtUpload.addEventListener("click", () => srtInput?.click());
      srtUpload.addEventListener("dragover", (e) => {
        e.preventDefault();
        srtUpload.classList.add("drag-over");
      });
      srtUpload.addEventListener("dragleave", () => {
        srtUpload.classList.remove("drag-over");
      });
      srtUpload.addEventListener("drop", (e) => {
        e.preventDefault();
        srtUpload.classList.remove("drag-over");
        this.handleSrtSelect(e.dataTransfer.files);
      });
    }

    if (srtInput) {
      srtInput.addEventListener("change", (e) =>
        this.handleSrtSelect(e.target.files),
      );
    }
  }

  handleVideoSelect(files) {
    if (files.length === 0) return;

    const file = files[0];
    const validation = validateFile(file, {
      maxSize: CONFIG.MAX_VIDEO_SIZE,
      allowedExtensions: CONFIG.SUPPORTED_VIDEO_FORMATS,
    });

    if (!validation.valid) {
      showToast(validation.error, "error");
      return;
    }

    this.videoFile = file;
    const fileName = document.getElementById("videoFileName");
    if (fileName) {
      fileName.textContent = `📹 ${file.name} (${formatFileSize(file.size)})`;
    }
    document.getElementById("videoUpload")?.classList.add("has-file");
    showToast("Video đã chọn!", "success");
    this.updateStartButton();
  }

  handleSrtSelect(files) {
    if (files.length === 0) return;

    const file = files[0];
    if (!file.name.endsWith(".srt")) {
      showToast("Chỉ chấp nhận file .srt", "error");
      return;
    }

    this.srtFile = file;
    const fileName = document.getElementById("srtFileName");
    if (fileName) {
      fileName.textContent = `📄 ${file.name} (${formatFileSize(file.size)})`;
    }
    document.getElementById("srtUpload")?.classList.add("has-file");
    showToast("Phụ đề đã chọn!", "success");
    this.updateStartButton();
  }

  setupTabs() {
    const tabButtons = document.querySelectorAll(".tab-btn");
    tabButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        tabButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");

        const tabName = btn.dataset.tab;
        storageService.setItem("vidlearn_active_tab", tabName);
        document.querySelectorAll(".tab-content").forEach((tab) => {
          tab.style.display = "none";
        });

        const tabEl = document.getElementById(`tab-${tabName}`);
        if (tabEl) {
          tabEl.style.display = "block";
        }
      });
    });

    const savedTab = storageService.getItem("vidlearn_active_tab");
    if (savedTab) {
      const btn = document.querySelector(`.tab-btn[data-tab="${savedTab}"]`);
      if (btn) btn.click();
    }

    // Audio only toggle
    const audioToggle = document.getElementById("audioOnlyToggle");
    if (audioToggle) {
      audioToggle.addEventListener("change", () => {
        this.audioOnly = audioToggle.checked;
        this.updateStartButton();
      });
    }
  }

  updateStartButton() {
    const startBtn = document.getElementById("startBtn");
    if (!startBtn) return;

    const activeTab = document.querySelector(".tab-btn.active")?.dataset.tab;
    if (activeTab === "drive") {
      // Drive mode: enable if drive files selected (handled by DriveComponent)
      return;
    }
    // Local mode
    const hasRequired = this.srtFile && (this.audioOnly || this.videoFile);
    startBtn.disabled = !hasRequired;
  }

  setupSubmitButton() {
    const submitBtn = document.getElementById("startBtn");
    if (submitBtn) {
      submitBtn.addEventListener("click", () => this.submitUpload());
    }
  }

  async submitUpload() {
    if (!this.srtFile) {
      showToast("Vui lòng chọn phụ đề", "error");
      return;
    }

    if (!this.audioOnly && !this.videoFile) {
      showToast("Vui lòng chọn video", "error");
      return;
    }

    const ttsEngineSelect = document.getElementById("globalTtsEngineSelect");
    const ttsEngine = ttsEngineSelect ? ttsEngineSelect.value : "edge";
    const ttsVoiceSelect = document.getElementById("globalTtsVoiceSelect");
    const ttsVoice = ttsVoiceSelect ? ttsVoiceSelect.value : null;

    // Show confirmation summary before submitting
    const confirmed = await showJobConfirmation([
      { icon: "fas fa-video", label: "Video", value: this.videoFile?.name || "(Chỉ audio – không có video)" },
      { icon: "fas fa-file-lines", label: "Phụ đề (SRT)", value: this.srtFile.name },
      { icon: "fas fa-sliders", label: "Chế độ xuất", value: this.audioOnly ? "Chỉ Audio (Nhanh nhất)" : "Video + Audio đầy đủ" },
      { icon: "fas fa-microphone", label: "Công nghệ TTS", value: getEngineLabel(ttsEngine), highlight: true },
      { icon: "fas fa-comment-dots", label: "Giọng đọc AI", value: getVoiceLabel(ttsVoice), highlight: true },
    ]);

    if (!confirmed) return;

    try {
      const submitBtn = document.getElementById("startBtn");
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Đang tải lên...";
      }

      const response = await apiService.uploadFiles(
        this.videoFile,
        this.srtFile,
        this.audioOnly,
        ttsEngine,
        ttsVoice
      );

      const job = await jobService.startJob(response);
      storageService.addToHistory(response.job_id, {
        name: this.srtFile.name,
        audioOnly: this.audioOnly,
        ttsEngine: ttsEngine,
        ttsVoice: ttsVoice,
      });

      showToast(CONFIG.MESSAGES.UPLOAD_SUCCESS, "success");
      
      // Dispatch event to show progress screen
      window.dispatchEvent(new CustomEvent("vidlearn:jobStarted", { detail: { jobId: response.job_id } }));

      this.resetForm();

      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fas fa-sparkles"></i> Bắt đầu tạo bài học AI';
      }
    } catch (error) {
      showToast(error.message || CONFIG.MESSAGES.PROCESSING_ERROR, "error");
      const submitBtn = document.getElementById("startBtn");
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fas fa-sparkles"></i> Bắt đầu tạo bài học AI';
      }
    }
  }

  resetForm() {
    this.videoFile = null;
    this.srtFile = null;
    const videoFileName = document.getElementById("videoFileName");
    const srtFileName = document.getElementById("srtFileName");
    if (videoFileName) videoFileName.textContent = "";
    if (srtFileName) srtFileName.textContent = "";
    document.getElementById("videoUpload")?.classList.remove("has-file");
    document.getElementById("srtUpload")?.classList.remove("has-file");
    const startBtn = document.getElementById("startBtn");
    if (startBtn) startBtn.disabled = true;
  }

  async addToQueue() {
    if (!this.srtFile) {
      return showToast("Vui lòng chọn file phụ đề", "error");
    }
    if (!this.audioOnly && !this.videoFile) {
      return showToast("Vui lòng chọn file video", "error");
    }

    const ttsEngineSelect = document.getElementById("globalTtsEngineSelect");
    const ttsEngine = ttsEngineSelect ? ttsEngineSelect.value : "edge";
    const ttsVoiceSelect = document.getElementById("globalTtsVoiceSelect");
    const ttsVoice = ttsVoiceSelect ? ttsVoiceSelect.value : null;

    const confirmed = await showJobConfirmation([
      { icon: "fas fa-desktop", label: "Nguồn", value: "File Cục Bộ (Local)" },
      { icon: "fas fa-video", label: "Video", value: this.videoFile ? this.videoFile.name : "(Chỉ audio)" },
      { icon: "fas fa-file-lines", label: "Phụ đề (SRT)", value: this.srtFile.name },
      { icon: "fas fa-sliders", label: "Chế độ xuất", value: this.audioOnly ? "Chỉ Audio (Nhanh nhất)" : "Video + Audio đầy đủ" },
      { icon: "fas fa-microphone", label: "Công nghệ TTS", value: getEngineLabel(ttsEngine), highlight: true },
      { icon: "fas fa-comment-dots", label: "Giọng đọc AI", value: getVoiceLabel(ttsVoice), highlight: true },
    ]);

    if (!confirmed) return;

    try {
      queueService.addToQueue({
        name: this.srtFile.name,
        type: "upload",
        audioOnly: this.audioOnly,
        ttsEngine: ttsEngine,
        ttsVoice: ttsVoice,
        fileData: {
          videoFile: this.videoFile,
          srtFile: this.srtFile
        }
      });

      showToast("Đã thêm vào hàng đợi!", "success");
      this.resetForm();
    } catch (error) {
      showToast("Lỗi thêm hàng đợi: " + error.message, "error");
    }
  }
}
