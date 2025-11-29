const API_URL = "http://localhost:8000";
window.onerror = function (msg, url, line, col, err) {
  console.error("🔥 GLOBAL ERROR:", msg, "at", line + ":" + col, err);
};
// Elements
const videoUpload = document.getElementById("videoUpload");
const srtUpload = document.getElementById("srtUpload");
const videoInput = document.getElementById("videoInput");
const srtInput = document.getElementById("srtInput");
const videoFileName = document.getElementById("videoFileName");
const srtFileName = document.getElementById("srtFileName");
const startBtn = document.getElementById("startBtn");

const uploadSection = document.getElementById("uploadSection");
const progressSection = document.getElementById("progressSection");
const resultSection = document.getElementById("resultSection");
const errorSection = document.getElementById("errorSection");

const progressFill = document.getElementById("progressFill");
const progressPercent = document.getElementById("progressPercent");
const progressMessage = document.getElementById("progressMessage");
const progressSteps = document.getElementById("progressSteps");

const resultVideo = document.getElementById("resultVideo");
const downloadBtn = document.getElementById("downloadBtn");
const newJobBtn = document.getElementById("newJobBtn");
const retryBtn = document.getElementById("retryBtn");
const errorMessage = document.getElementById("errorMessage");

let videoFile = null;
let srtFile = null;
let currentJobId = null;

// ============================================
// FIX: Hàm kiểm tra file tồn tại
// ============================================
function checkFiles() {
  if (videoFile && srtFile) {
    startBtn.disabled = false;
  } else {
    startBtn.disabled = true;
  }
}

// ============================================
// Upload Handlers
// ============================================
videoUpload.addEventListener("click", () => videoInput.click());
srtUpload.addEventListener("click", () => srtInput.click());

videoInput.addEventListener("change", (e) => {
  videoFile = e.target.files[0];
  if (videoFile) {
    videoFileName.textContent = videoFile.name;
    videoUpload.classList.add("has-file");
    checkFiles();
  }
});

srtInput.addEventListener("change", (e) => {
  srtFile = e.target.files[0];
  if (srtFile) {
    srtFileName.textContent = srtFile.name;
    srtUpload.classList.add("has-file");
    checkFiles();
  }
});

// ============================================
// Start Processing
// ============================================
startBtn.addEventListener("click", async () => {
  startBtn.disabled = true;
  startBtn.textContent = "Đang upload...";

  try {
    const formData = new FormData();
    formData.append("video", videoFile);
    formData.append("srt", srtFile);

    const response = await fetch(`${API_URL}/api/upload`, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) throw new Error("Upload failed");

    const data = await response.json();
    currentJobId = data.job_id;

    uploadSection.style.display = "none";
    progressSection.style.display = "block";

    connectSSE(currentJobId);
  } catch (error) {
    showError("Lỗi upload: " + error.message);
    startBtn.disabled = false;
    startBtn.textContent = "Bắt đầu xử lý";
  }
});

// ============================================
// SSE Progress Listener
// ============================================
function connectSSE(jobId) {
  const evt = new EventSource(`${API_URL}/events/${jobId}`);

  evt.onmessage = (event) => {
    const data = JSON.parse(event.data);
    updateProgress(data);

    if (data.status === "completed") {
      evt.close();
      showResult(jobId);
    }

    if (data.status === "error") {
      evt.close();
      showError(data.message);
    }
  };

  evt.onerror = () => {
    console.warn("SSE error – browser auto reconnect.");
  };
}

// ============================================
// Update Progress UI
// ============================================
function updateProgress(data) {
  const { percent, message } = data;

  progressFill.style.width = `${percent}%`;
  progressPercent.textContent = `${percent}%`;
  progressMessage.textContent = message;

  const stepMap = {
    10: "parse",
    20: "rewrite",
    40: "tts",
    70: "audio",
    85: "merge",
  };

  Object.entries(stepMap).forEach(([threshold, stepName]) => {
    const step = progressSteps.querySelector(`[data-step="${stepName}"]`);
    if (percent >= threshold) {
      step.classList.remove("active");
      step.classList.add("completed");
    } else if (percent >= threshold - 10) {
      step.classList.add("active");
    }
  });
}

// ============================================
// Result UI
// ============================================
function showResult(jobId) {
  const url = `${API_URL}/api/download/${jobId}`;
  resultVideo.src = url;

  resultVideo.onloadeddata = () => {
    progressSection.style.display = "none";
    resultSection.style.display = "block";
  };

  downloadBtn.onclick = () => window.open(url, "_blank");
  newJobBtn.onclick = () => location.reload();
}

// ============================================
// Error UI
// ============================================
function showError(msg) {
  uploadSection.style.display = "none";
  progressSection.style.display = "none";
  resultSection.style.display = "none";

  errorSection.style.display = "block";
  errorMessage.textContent = msg;

  retryBtn.onclick = () => location.reload();
}
