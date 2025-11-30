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

// Learning elements
const learnBtn = document.getElementById("learnBtn");
const learningContent = document.getElementById("learningContent");

let videoFile = null;
let srtFile = null;
let currentJobId = null;

// ============================================
// Check files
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
    if (!step) return;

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
  // FIX: Cập nhật currentJobId để nút Learn hoạt động
  currentJobId = jobId;

  const url = `${API_URL}/api/download/${jobId}`;
  resultVideo.src = url;

  resultVideo.onloadeddata = () => {
    progressSection.style.display = "none";
    resultSection.style.display = "block";
  };

  downloadBtn.onclick = () => window.open(url, "_blank");
  newJobBtn.onclick = () => location.reload();

  // Reset learning panel
  learningContent.innerHTML = "";
  resultSection.scrollIntoView({ behavior: "smooth" });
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

// ============================================
// LEARNING FEATURE
// ============================================
learnBtn.onclick = async () => {
  if (!currentJobId) {
    console.error("No job ID available");
    learningContent.innerHTML =
      '<div class="loading">⚠️ Chưa có video để phân tích.</div>';
    return;
  }

  console.log("Learning from job:", currentJobId);
  learningContent.innerHTML =
    '<div class="loading">⏳ Đang phân tích nội dung video bằng AI...</div>';

  try {
    const res = await fetch(`${API_URL}/api/learn/${currentJobId}`);
    console.log("Learn API response status:", res.status);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      const msg = err.error || "Không thể phân tích video.";
      learningContent.innerHTML = `<p class="loading">❌ ${msg}</p>`;
      return;
    }

    const data = await res.json();
    console.log("Learn data:", data);
    renderLearningUI(data);
  } catch (err) {
    console.error("Learn error:", err);
    learningContent.innerHTML =
      '<p class="loading">❌ Có lỗi khi gọi AI. Vui lòng thử lại.</p>';
  }
};

function renderLearningUI(data) {
  // FIX: Sửa lỗi template string và logic render
  const reviewPoints = (data.review_points || [])
    .map((p) => `<p>• ${p}</p>`)
    .join("");

  const highlights = (data.highlights || [])
    .map((p) => `<p>⚡ ${p}</p>`)
    .join("");

  const itTerms = (data.it_terms || [])
    .map(
      (t) => `
      <div class="term-card">
        <strong>${t.term}</strong>
        <p><b>Định nghĩa:</b> ${t.definition}</p>
        <p><b>Ví dụ:</b> ${t.example}</p>
      </div>
    `
    )
    .join("");

  const basicQuestions = (data.interview_questions?.basic || [])
    .map((q) => `<li>${q}</li>`)
    .join("");

  const intermediateQuestions = (data.interview_questions?.intermediate || [])
    .map((q) => `<li>${q}</li>`)
    .join("");

  const advancedQuestions = (data.interview_questions?.advanced || [])
    .map((q) => `<li>${q}</li>`)
    .join("");

  learningContent.innerHTML = `
    <div class="learning-block">
      <h4>📄 Ghi chú bài học (Summary)</h4>
      <div class="learning-list">
        <p>${data.summary || "Không có dữ liệu."}</p>
      </div>
    </div>

    <div class="learning-block">
      <h4>📚 Nội dung cần ôn</h4>
      <div class="learning-list">
        ${reviewPoints || "<p>Không có dữ liệu.</p>"}
      </div>
    </div>

    <div class="learning-block">
      <h4>✨ Highlight quan trọng</h4>
      <div class="learning-list">
        ${highlights || "<p>Không có dữ liệu.</p>"}
      </div>
    </div>

    <div class="learning-block">
      <h4>🧩 Thuật ngữ IT quan trọng</h4>
      ${itTerms || "<p class='loading'>Không tìm thấy thuật ngữ đặc biệt.</p>"}
    </div>

    <div class="learning-block interview-block">
      <h4>💼 Câu hỏi phỏng vấn</h4>

      <h5>Cơ bản</h5>
      <ul>
        ${basicQuestions || "<li>Chưa có câu hỏi.</li>"}
      </ul>

      <h5>Trung bình</h5>
      <ul>
        ${intermediateQuestions || "<li>Chưa có câu hỏi.</li>"}
      </ul>

      <h5>Nâng cao</h5>
      <ul>
        ${advancedQuestions || "<li>Chưa có câu hỏi.</li>"}
      </ul>
    </div>
  `;
}
