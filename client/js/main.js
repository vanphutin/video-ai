const API_URL = "http://localhost:8000";

window.onerror = function (msg, url, line, col, err) {
  console.error("🔥 GLOBAL ERROR:", msg, "at", line + ":" + col, err);
};

// ============================================
// UI ENHANCEMENTS: Sidebar, Toast, Animations
// ============================================
(function initUI() {
  const sidebarToggle = document.getElementById("sidebarToggle");
  const sidebar = document.getElementById("historySidebar");
  const overlay = document.getElementById("sidebarOverlay");

  if (sidebarToggle && sidebar) {
    sidebarToggle.addEventListener("click", () => {
      sidebar.classList.toggle("open");
      if (overlay) overlay.classList.toggle("show");
    });
  }
  if (overlay) {
    overlay.addEventListener("click", () => {
      sidebar.classList.remove("open");
      overlay.classList.remove("show");
    });
  }
})();

function showToast(message, type = "info", duration = 3500) {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  const icons = { success: "fa-check-circle", error: "fa-times-circle", info: "fa-info-circle" };
  toast.innerHTML = `<i class="fas ${icons[type] || icons.info}" style="color:${type === 'success' ? 'var(--accent-emerald-light)' : type === 'error' ? '#f87171' : 'var(--accent-blue-light)'}"></i> ${message}`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(100px)";
    toast.style.transition = "all .3s ease";
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ============================================
// PROJECT HISTORY MANAGEMENT (localStorage)
// ============================================
function getHistory() {
  try {
    const raw = localStorage.getItem("vidlearn_history");
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error("Failed to load history from localStorage:", e);
    return [];
  }
}

function saveHistory(history) {
  try {
    localStorage.setItem("vidlearn_history", JSON.stringify(history));
  } catch (e) {
    console.error("Failed to save history to localStorage:", e);
  }
}

function addJobToHistory(jobId, name, audioOnly, videoId = null, videoName = null, srtId = null, srtName = null) {
  const history = getHistory();
  if (history.some(h => h.id === jobId)) return;
  
  const newItem = {
    id: jobId,
    name: name || "Dự án mới",
    date: new Date().toLocaleString("vi-VN"),
    status: "processing",
    audioOnly: audioOnly,
    videoId: videoId,
    videoName: videoName,
    srtId: srtId,
    srtName: srtName
  };
  
  history.unshift(newItem);
  saveHistory(history);
  renderHistoryUI();
}

function updateJobStatusInHistory(jobId, status) {
  const history = getHistory();
  const item = history.find(h => h.id === jobId);
  if (item) {
    item.status = status;
    saveHistory(history);
    renderHistoryUI();
  }
}

function deleteJobFromHistory(jobId, event) {
  if (event) event.stopPropagation();
  if (!confirm("Bạn có chắc muốn xóa dự án này khỏi lịch sử?")) return;
  
  let history = getHistory();
  history = history.filter(h => h.id !== jobId);
  saveHistory(history);
  renderHistoryUI();
  
  if (currentJobId === jobId) {
    location.reload();
  }
}

function renderHistoryUI() {
  const list = document.getElementById("historyList");
  if (!list) return;
  
  const history = getHistory();
  if (history.length === 0) {
    list.innerHTML = '<div class="history-empty">Chưa có dự án nào được tạo.</div>';
    return;
  }
  
  list.innerHTML = history.map(h => {
    let statusClass = "status-processing";
    let statusText = "Đang chạy";
    if (h.status === "completed") {
      statusClass = "status-completed";
      statusText = "Hoàn thành";
    } else if (h.status === "error") {
      statusClass = "status-error";
      statusText = "Lỗi";
    }
    
    const activeClass = currentJobId === h.id ? "active" : "";
    
    return `
      <div class="history-item ${activeClass}" onclick="loadJobFromHistory('${h.id}')">
        <div class="history-item-info">
          <span class="history-item-name" title="${h.name}">${h.name}</span>
          <span class="history-item-date">${h.date} (${h.audioOnly ? 'Audio' : 'Video'})</span>
        </div>
        <div style="display: flex; align-items: center; gap: 4px;">
          <span class="history-status-badge ${statusClass}">${statusText}</span>
          <button class="btn-delete-history" onclick="deleteJobFromHistory('${h.id}', event)">
            <i class="fas fa-trash"></i>
          </button>
        </div>
      </div>
    `;
  }).join("");
}

async function loadJobFromHistory(jobId) {
  currentJobId = jobId;
  renderHistoryUI();
  
  try {
    const res = await fetch(`${API_URL}/api/status/${jobId}`);
    if (!res.ok) {
      updateJobStatusInHistory(jobId, "error");
      showError("Không thể tải trạng thái dự án. Có thể dự án đã bị xóa trên server.");
      return;
    }
    
    const data = await res.json();
    
    if (data.status === "completed") {
      updateJobStatusInHistory(jobId, "completed");
      uploadSection.style.display = "none";
      progressSection.style.display = "none";
      errorSection.style.display = "none";
      showResult(jobId);
    } else if (data.status === "error") {
      updateJobStatusInHistory(jobId, "error");
      showError(data.message || "Dự án gặp sự cố.");
    } else {
      updateJobStatusInHistory(jobId, "processing");
      uploadSection.style.display = "none";
      progressSection.style.display = "block";
      resultSection.style.display = "none";
      errorSection.style.display = "none";
      
      progressFill.style.width = "0%";
      progressPercent.textContent = "0%";
      progressMessage.textContent = "Đang kết nối lại...";
      
      const steps = progressSteps.querySelectorAll(".step");
      steps.forEach(s => s.className = "step");
      
      connectSSE(jobId);
    }
  } catch (err) {
    showError("Lỗi tải thông tin dự án: " + err.message);
  }
}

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
// Google Drive & Tab Logic
// ============================================
let activeTab = "local";
let activeDriveMethod = "link"; // "link" or "explore"
let selectedExplorerVideoId = null;
let selectedExplorerSrtId = null;
let selectedExplorerVideoName = null;
let selectedExplorerSrtName = null;
let currentFolderFiles = [];
let breadcrumbsStack = [{ id: "root", name: "Drive của tôi" }];

// Tab Switching (Main)
const tabButtons = document.querySelectorAll(".tab-btn");
const tabContents = document.querySelectorAll(".tab-content");

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    tabButtons.forEach((b) => b.classList.remove("active"));
    tabContents.forEach((c) => {
      c.classList.remove("active");
      c.style.display = "none";
    });

    btn.classList.add("active");
    activeTab = btn.getAttribute("data-tab");
    const content = document.getElementById(`tab-${activeTab}`);
    if (content) {
      content.classList.add("active");
      content.style.display = "block";
    }

    if (activeTab === "drive" && activeDriveMethod === "explore") {
      checkDriveStatus();
    }

    checkFiles();
  });
});

// Sub-Tab Switching (Google Drive method: Link vs Explore)
const subTabButtons = document.querySelectorAll(".sub-tab-btn");
const subTabContents = document.querySelectorAll(".sub-tab-content");

subTabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    subTabButtons.forEach((b) => b.classList.remove("active"));
    subTabContents.forEach((c) => {
      c.classList.remove("active");
      c.style.display = "none";
    });

    btn.classList.add("active");
    activeDriveMethod = btn.getAttribute("data-subtab");
    const content = document.getElementById(`sub-tab-${activeDriveMethod}`);
    if (content) {
      content.classList.add("active");
      content.style.display = "block";
    }

    if (activeDriveMethod === "explore") {
      checkDriveStatus();
    }

    checkFiles();
  });
});

// Check files to enable/disable Start Button
function checkFiles() {
  const audioOnly = document.getElementById("audioOnlyToggle").checked;
  if (activeTab === "local") {
    startBtn.disabled = !(srtFile && (audioOnly || videoFile));
  } else if (activeTab === "drive") {
    if (activeDriveMethod === "link") {
      const videoUrl = document.getElementById("driveVideoUrl").value.trim();
      const srtUrl = document.getElementById("driveSrtUrl").value.trim();
      const isFolderLink = srtUrl.includes("/folders/");
      if (isFolderLink) {
        startBtn.disabled = false;
      } else {
        startBtn.disabled = !(srtUrl && (audioOnly || videoUrl));
      }
    } else if (activeDriveMethod === "explore") {
      startBtn.disabled = !(selectedExplorerSrtId && (audioOnly || selectedExplorerVideoId));
    }
  }
}

// Event Listeners for inputs
document.getElementById("driveVideoUrl").addEventListener("input", checkFiles);
document.getElementById("driveSrtUrl").addEventListener("input", checkFiles);
document.getElementById("audioOnlyToggle").addEventListener("change", checkFiles);

// Check Google Drive connection status
async function checkDriveStatus() {
  try {
    const res = await fetch(`${API_URL}/api/drive/status`);
    if (!res.ok) throw new Error("Could not check Drive status");
    const data = await res.json();
    
    const driveNoCreds = document.getElementById("driveNoCreds");
    const driveLoginRequired = document.getElementById("driveLoginRequired");
    const driveExplorer = document.getElementById("driveExplorer");
    
    driveNoCreds.style.display = "none";
    driveLoginRequired.style.display = "none";
    driveExplorer.style.display = "none";
    
    if (!data.has_credentials) {
      driveNoCreds.style.display = "flex";
    } else if (!data.authenticated) {
      driveLoginRequired.style.display = "flex";
    } else {
      driveExplorer.style.display = "block";
      loadDriveFolder("root");
    }
  } catch (err) {
    console.error("Check drive status error:", err);
  }
}

// Connect Google Drive
const driveLoginBtn = document.getElementById("driveLoginBtn");
driveLoginBtn.addEventListener("click", async () => {
  try {
    const res = await fetch(`${API_URL}/api/drive/auth_url`);
    if (!res.ok) {
      const err = await res.json();
      showToast("Lỗi: " + (err.error || "Không thể lấy link xác thực"), "error");
      return;
    }
    const data = await res.json();
    
    const width = 600, height = 700;
    const left = (window.innerWidth - width) / 2;
    const top = (window.innerHeight - height) / 2;
    const popup = window.open(
      data.auth_url,
      "Google Drive Authentication",
      `width=${width},height=${height},left=${left},top=${top}`
    );
    
    const timer = setInterval(async () => {
      if (!popup || popup.closed) {
        clearInterval(timer);
        await checkDriveStatus();
      }
    }, 1000);
  } catch (err) {
    showToast("Lỗi kết nối: " + err.message, "error");
  }
});

// Logout Google Drive
const driveLogoutBtn = document.getElementById("driveLogoutBtn");
driveLogoutBtn.addEventListener("click", async () => {
  if (!confirm("Bạn có chắc chắn muốn đăng xuất tài khoản Google Drive?")) return;
  try {
    await fetch(`${API_URL}/api/drive/logout`, { method: "POST" });
    selectedExplorerVideoId = null;
    selectedExplorerSrtId = null;
    selectedExplorerVideoName = null;
    selectedExplorerSrtName = null;
    document.getElementById("selectedDriveVideoName").textContent = "Chưa chọn file video";
    document.getElementById("selectedDriveSrtName").textContent = "Chưa chọn file phụ đề";
    checkDriveStatus();
  } catch (err) {
    console.error("Logout error:", err);
  }
});

// Load files/folders from Drive ID
async function loadDriveFolder(folderId) {
  const loading = document.getElementById("explorerLoading");
  const list = document.getElementById("explorerList");
  
  loading.style.display = "flex";
  list.innerHTML = "";
  
  try {
    const res = await fetch(`${API_URL}/api/drive/list?folder_id=${folderId}`);
    if (res.status === 401) {
      checkDriveStatus();
      return;
    }
    if (!res.ok) throw new Error("Could not list folder contents");
    const data = await res.json();
    
    currentFolderFiles = data.files || [];
    renderExplorerList(currentFolderFiles);
    renderBreadcrumbs();
    
    // Automatically build dashboard for current folder if it contains videos
    const hasVideos = currentFolderFiles.some(file => {
      const isShortcut = file.mimeType === "application/vnd.google-apps.shortcut";
      const targetMimeType = isShortcut && file.shortcutDetails ? file.shortcutDetails.targetMimeType : file.mimeType;
      return targetMimeType && targetMimeType.startsWith("video/");
    });
    
    if (hasVideos) {
      const currentFolderName = breadcrumbsStack[breadcrumbsStack.length - 1]?.name || "";
      buildCourseDashboard(currentFolderFiles, currentFolderName);
    } else {
      document.getElementById("courseDashboardSection").style.display = "none";
    }
  } catch (err) {
    list.innerHTML = `<div class="explorer-loading">❌ Có lỗi xảy ra: ${err.message}</div>`;
  } finally {
    loading.style.display = "none";
  }
}

// Render Breadcrumbs
function renderBreadcrumbs() {
  const container = document.getElementById("driveBreadcrumbs");
  container.innerHTML = "";
  
  breadcrumbsStack.forEach((crumb, index) => {
    const isLast = index === breadcrumbsStack.length - 1;
    const item = document.createElement("span");
    item.className = "breadcrumb-item";
    item.setAttribute("data-id", crumb.id);
    
    if (crumb.id === "root") {
      item.innerHTML = `<i class="fas fa-hdd"></i> ${crumb.name}`;
    } else {
      item.textContent = crumb.name;
    }
    
    if (!isLast) {
      item.addEventListener("click", () => {
        breadcrumbsStack = breadcrumbsStack.slice(0, index + 1);
        loadDriveFolder(crumb.id);
      });
    }
    container.appendChild(item);
  });
}

// Render Drive Files list
function renderExplorerList(files) {
  const list = document.getElementById("explorerList");
  list.innerHTML = "";
  
  if (files.length === 0) {
    list.innerHTML = '<div class="explorer-loading">Thư mục trống hoặc không có file khả dụng.</div>';
    return;
  }
  
  files.forEach((file) => {
    // Check if it's a shortcut and resolve the target info
    const isShortcut = file.mimeType === "application/vnd.google-apps.shortcut";
    const targetMimeType = isShortcut && file.shortcutDetails ? file.shortcutDetails.targetMimeType : file.mimeType;
    const targetId = isShortcut && file.shortcutDetails ? file.shortcutDetails.targetId : file.id;

    const isFolder = targetMimeType === "application/vnd.google-apps.folder";
    const isVideo = targetMimeType && targetMimeType.startsWith("video/");
    const isSrt = file.name.endsWith(".srt") || targetMimeType === "application/x-subrip";
    
    const item = document.createElement("div");
    item.className = `explorer-item ${isFolder ? "is-folder" : ""}`;
    
    let iconClass = "fa-file file";
    if (isFolder) iconClass = "fa-folder folder";
    else if (isVideo) iconClass = "fa-video video";
    else if (isSrt) iconClass = "fa-file-code srt";
    
    const leftSide = document.createElement("div");
    leftSide.className = "item-left";
    leftSide.innerHTML = `<i class="fas ${iconClass} item-icon"></i><span class="item-name" title="${file.name}">${file.name}</span>`;
    
    if (isFolder) {
      leftSide.addEventListener("click", () => {
        breadcrumbsStack.push({ id: targetId, name: file.name });
        loadDriveFolder(targetId);
      });
    }
    
    item.appendChild(leftSide);
    
    const actions = document.createElement("div");
    actions.className = "item-actions";
    
    if (isFolder) {
      const btnFolder = document.createElement("button");
      btnFolder.className = `btn-select srt-select ${selectedExplorerSrtId === targetId ? "active" : ""}`;
      btnFolder.textContent = selectedExplorerSrtId === targetId ? "Đã Chọn T.Mục" : "Chọn T.Mục";
      btnFolder.addEventListener("click", (e) => {
        e.stopPropagation();
        selectFolderForExplorer(targetId, file.name);
      });
      actions.appendChild(btnFolder);
      item.appendChild(actions);
    } else {
      if (isVideo) {
        const btnVideo = document.createElement("button");
        btnVideo.className = `btn-select video-select ${selectedExplorerVideoId === targetId ? "active" : ""}`;
        btnVideo.textContent = selectedExplorerVideoId === targetId ? "Đã Chọn Video" : "Chọn Video";
        btnVideo.addEventListener("click", (e) => {
          e.stopPropagation();
          selectFileForExplorer(targetId, file.name, "video");
        });
        actions.appendChild(btnVideo);
      }
      
      if (isSrt) {
        const btnSrt = document.createElement("button");
        btnSrt.className = `btn-select srt-select ${selectedExplorerSrtId === targetId ? "active" : ""}`;
        btnSrt.textContent = selectedExplorerSrtId === targetId ? "Đã Chọn Phụ Đề" : "Chọn Phụ Đề";
        btnSrt.addEventListener("click", (e) => {
          e.stopPropagation();
          selectFileForExplorer(targetId, file.name, "srt");
        });
        actions.appendChild(btnSrt);
      }
      
      item.appendChild(actions);
    }
    
    list.appendChild(item);
  });
}

// Select file in Explorer
function selectFileForExplorer(id, name, type) {
  if (type === "video") {
    selectedExplorerVideoId = id;
    selectedExplorerVideoName = name;
    document.getElementById("selectedDriveVideoName").textContent = name;
  } else if (type === "srt") {
    selectedExplorerSrtId = id;
    selectedExplorerSrtName = name;
    document.getElementById("selectedDriveSrtName").textContent = name;
  }
  
  renderExplorerList(currentFolderFiles);
  checkFiles();
}

// Select folder in Explorer
async function selectFolderForExplorer(id, name) {
  selectedExplorerVideoId = id;
  selectedExplorerSrtId = id;
  selectedExplorerVideoName = `[Thư mục] ${name}`;
  selectedExplorerSrtName = `[Thư mục] ${name}`;
  
  document.getElementById("selectedDriveVideoName").textContent = `[Thư mục] ${name}`;
  document.getElementById("selectedDriveSrtName").textContent = `[Thư mục] ${name}`;
  
  renderExplorerList(currentFolderFiles);
  checkFiles();

  // Enter Course Study Mode directly!
  enterCourseMode(id, name);
}

// Build Course Dashboard from files in a folder
function buildCourseDashboard(files, folderName = "") {
  currentCourseFiles = files;
  currentCourseName = folderName;

  const dashSection = document.getElementById("courseDashboardSection");
  const dashFolderName = document.getElementById("courseDashboardFolderName");
  const dashList = document.getElementById("courseDashboardList");
  
  // Group and match
  const { pairs, unmatchedSrts, allSrts } = matchVideosAndSrts(files);
  
  if (pairs.length === 0) {
    dashSection.style.display = "none";
    return;
  }
  
  dashFolderName.textContent = folderName ? `"${folderName}"` : "";
  dashList.innerHTML = "";
  dashSection.style.display = "block";
  
  pairs.forEach((pair) => {
    const tr = document.createElement("tr");
    tr.id = `course-row-${pair.video.id}`;
    
    // Clean name for lesson title
    const cleanName = pair.video.name.substring(0, pair.video.name.lastIndexOf('.')) || pair.video.name;
    
    // Video cell
    const videoCellHtml = `<div style="font-weight: 500; color: var(--text);">${pair.video.name}</div>`;
    
    // SRT cell
    let srtCellHtml = "";
    if (pair.srt) {
      if (pair.availableSrts.length <= 1) {
        // Single match: simple badge + text
        srtCellHtml = `
          <span class="badge-matched"><i class="fas fa-check"></i> Tự khớp</span>
          <div style="font-size: 0.8rem; color: var(--text-light); margin-top: 4px;" data-srt-id="${pair.srt.id}" class="pair-srt-name">${pair.srt.name}</div>
        `;
      } else {
        // Multiple candidates: dropdown select
        const options = pair.availableSrts.map(s => 
          `<option value="${s.id}" ${s.id === pair.srt.id ? 'selected' : ''}>${s.name}</option>`
        ).join("");
        srtCellHtml = `
          <span class="badge-matched" style="margin-bottom: 4px;"><i class="fas fa-language"></i> Nhiều ngôn ngữ</span>
          <div>
            <select class="dash-srt-select" data-video-id="${pair.video.id}">
              ${options}
            </select>
          </div>
        `;
      }
    } else {
      // No match: warning badge + select from all SRTs in folder
      const allSrtOptions = [
        '<option value="">-- Chọn phụ đề (.srt) --</option>',
        ...allSrts.map(s => `<option value="${s.id}">${s.name}</option>`)
      ].join("");
      srtCellHtml = `
        <span class="badge-missing" style="margin-bottom: 4px;"><i class="fas fa-exclamation-triangle"></i> Thiếu phụ đề</span>
        <div>
          <select class="dash-srt-select srt-missing-select" data-video-id="${pair.video.id}">
            ${allSrtOptions}
          </select>
        </div>
      `;
    }
    
    tr.innerHTML = `
      <td style="max-width: 250px; font-weight: 600; color: var(--primary); text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">
        ${cleanName}
      </td>
      <td style="max-width: 200px; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">
        ${videoCellHtml}
      </td>
      <td style="max-width: 220px;">
        ${srtCellHtml}
      </td>
      <td>
        <button class="btn-select-pair" data-video-id="${pair.video.id}" data-video-name="${pair.video.name}">
          Chọn bài học
        </button>
      </td>
    `;
    
    // Add event listener to the "Select" button
    const btn = tr.querySelector(".btn-select-pair");
    btn.addEventListener("click", () => {
      // Find selected SRT ID and Name
      const srtSelect = tr.querySelector(".dash-srt-select");
      let srtId = "";
      let srtName = "";
      
      if (srtSelect) {
        srtId = srtSelect.value;
        srtName = srtSelect.options[srtSelect.selectedIndex]?.text || "";
      } else {
        const srtNameDiv = tr.querySelector(".pair-srt-name");
        srtId = srtNameDiv ? srtNameDiv.getAttribute("data-srt-id") : "";
        srtName = srtNameDiv ? srtNameDiv.textContent : "";
      }
      
      if (!srtId) {
        showToast("Vui lòng chọn phụ đề .srt cho bài học này!", "error");
        return;
      }
      
      // Select files
      selectedExplorerVideoId = pair.video.id;
      selectedExplorerVideoName = pair.video.name;
      selectedExplorerSrtId = srtId;
      selectedExplorerSrtName = srtName;
      
      // Highlight active row in table
      dashList.querySelectorAll("tr").forEach(r => r.classList.remove("active"));
      tr.classList.add("active");
      
      // Highlight in summary
      document.getElementById("selectedDriveVideoName").textContent = pair.video.name;
      document.getElementById("selectedDriveSrtName").textContent = srtName;
      
      // Enable start button
      checkFiles();
      
      // Scroll smoothly to summary / start button
      const summaryDiv = document.querySelector(".drive-selected-summary");
      if (summaryDiv) {
        summaryDiv.scrollIntoView({ behavior: 'smooth' });
      }
    });
    
    dashList.appendChild(tr);
  });
}

// Matching Helper Algorithm
function matchVideosAndSrts(files) {
  const videos = [];
  const srts = [];
  const folders = [];
  
  files.forEach(file => {
    const isShortcut = file.mimeType === "application/vnd.google-apps.shortcut";
    const targetMimeType = isShortcut && file.shortcutDetails ? file.shortcutDetails.targetMimeType : file.mimeType;
    const targetId = isShortcut && file.shortcutDetails ? file.shortcutDetails.targetId : file.id;

    const isFolder = targetMimeType === "application/vnd.google-apps.folder";
    const isVideo = targetMimeType && targetMimeType.startsWith("video/");
    const isSrt = file.name.endsWith(".srt") || targetMimeType === "application/x-subrip";
    
    const fileInfo = {
      id: targetId,
      name: file.name,
      mimeType: targetMimeType,
      size: file.size,
      videoMediaMetadata: file.videoMediaMetadata || (isShortcut && file.shortcutDetails ? file.shortcutDetails.videoMediaMetadata : null)
    };
    
    if (isFolder) {
      folders.push(fileInfo);
    } else if (isVideo) {
      videos.push(fileInfo);
    } else if (isSrt) {
      srts.push(fileInfo);
    }
  });
  
  const pairs = [];
  const matchedSrtIds = new Set();
  
  videos.forEach(video => {
    const videoBase = video.name.substring(0, video.name.lastIndexOf('.')).toLowerCase();
    
    // Find matching srts
    let bestMatch = null;
    const candidates = [];
    
    srts.forEach(srt => {
      const srtBase = srt.name.substring(0, srt.name.lastIndexOf('.')).toLowerCase();
      
      // Calculate a matching score
      let score = 0;
      if (srtBase === videoBase) {
        score = 100;
      } else if (srtBase.startsWith(videoBase)) {
        score = 80 - (srtBase.length - videoBase.length);
      } else if (videoBase.startsWith(srtBase)) {
        score = 60 - (videoBase.length - srtBase.length);
      } else if (srtBase.includes(videoBase) || videoBase.includes(srtBase)) {
        score = 40;
      }
      
      if (score > 0) {
        // Preference bonus for Vietnamese subtitles
        const srtLower = srt.name.toLowerCase();
        if (srtLower.includes("_vi") || srtLower.includes("_vn") || srtLower.includes("vi.srt") || srtLower.includes("vn.srt")) {
          score += 50;
        }
        candidates.push({ srt, score });
      }
    });
    
    // Sort candidates by score descending
    candidates.sort((a, b) => b.score - a.score);
    
    if (candidates.length > 0) {
      bestMatch = candidates[0].srt;
      candidates.forEach(c => matchedSrtIds.add(c.srt.id));
    }
    
    pairs.push({
      video,
      srt: bestMatch,
      availableSrts: candidates.map(c => c.srt)
    });
  });
  
  const unmatchedSrts = srts.filter(srt => !matchedSrtIds.has(srt.id));
  
  return { pairs, unmatchedSrts, allSrts: srts };
}

// ============================================
// Upload Handlers (Local Files)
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
  startBtn.textContent = "Đang kết nối...";

  const audioOnly = document.getElementById("audioOnlyToggle").checked;

  // Determine job name
  let jobName = "Dự án mới";
  if (activeTab === "local") {
    jobName = srtFile ? srtFile.name : (videoFile ? videoFile.name : "Dự án");
  } else if (activeTab === "drive") {
    if (activeDriveMethod === "link") {
      const srtUrl = document.getElementById("driveSrtUrl").value.trim();
      if (srtUrl.includes("/folders/")) {
        jobName = "[Thư mục] Google Drive";
      } else {
        jobName = srtUrl.substring(srtUrl.lastIndexOf('/') + 1) || "Dự án Drive";
        if (jobName.length > 25) jobName = jobName.substring(0, 25) + "...";
      }
    } else if (activeDriveMethod === "explore") {
      jobName = selectedExplorerSrtName || selectedExplorerVideoName || "Dự án Explorer";
    }
  }

  try {
    let jobId = null;

    if (activeTab === "local") {
      startBtn.textContent = "Đang tải file lên...";
      const formData = new FormData();
      if (videoFile) {
        formData.append("video", videoFile);
      }
      formData.append("srt", srtFile);
      formData.append("audio_only", audioOnly);

      const response = await fetch(`${API_URL}/api/upload`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) throw new Error("Upload thất bại");
      const data = await response.json();
      jobId = data.job_id;

    } else if (activeTab === "drive") {
      if (activeDriveMethod === "link") {
        startBtn.textContent = "Đang kết nối Drive...";
        const videoUrl = document.getElementById("driveVideoUrl").value.trim();
        const srtUrl = document.getElementById("driveSrtUrl").value.trim();
        
        const isFolderLink = srtUrl.includes("/folders/");
        const finalVideoUrl = isFolderLink ? "" : videoUrl;

        const response = await fetch(`${API_URL}/api/drive/process`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            video_id_or_url: finalVideoUrl,
            srt_id_or_url: srtUrl,
            source_type: "link",
            audio_only: audioOnly
          })
        });

        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.error || "Không thể khởi chạy job từ Google Drive link");
        }
        const data = await response.json();
        jobId = data.job_id;

      } else if (activeDriveMethod === "explore") {
        startBtn.textContent = "Đang chuẩn bị file...";
        const response = await fetch(`${API_URL}/api/drive/process`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            video_id_or_url: selectedExplorerVideoId || "",
            srt_id_or_url: selectedExplorerSrtId,
            source_type: "explorer",
            audio_only: audioOnly
          })
        });

        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.error || "Không thể khởi chạy job từ Google Drive Explorer");
        }
        const data = await response.json();
        jobId = data.job_id;
      }
    }

    if (!jobId) throw new Error("Không thể khởi tạo Job ID");

    currentJobId = jobId;
    let vId = null, vName = null, sId = null, sName = null;
    if (activeTab === "drive") {
      if (activeDriveMethod === "explore") {
        vId = selectedExplorerVideoId;
        vName = selectedExplorerVideoName;
        sId = selectedExplorerSrtId;
        sName = selectedExplorerSrtName;
      }
    } else {
      vName = videoFile ? videoFile.name : null;
      sName = srtFile ? srtFile.name : null;
    }
    addJobToHistory(jobId, jobName, audioOnly, vId, vName, sId, sName);
    
    // UI adjustment if audio only: hide merge video step in the progress view
    const mergeStep = progressSteps.querySelector('[data-step="merge"]');
    if (mergeStep) {
      mergeStep.style.display = audioOnly ? "none" : "block";
    }

    uploadSection.style.display = "none";
    progressSection.style.display = "block";

    connectSSE(currentJobId);
  } catch (error) {
    showError("Lỗi khởi tạo: " + error.message);
    startBtn.disabled = false;
    startBtn.textContent = "Bắt đầu tạo bài học AI";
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
      updateJobStatusInHistory(jobId, "completed");
      showResult(jobId);
    }

    if (data.status === "error") {
      evt.close();
      updateJobStatusInHistory(jobId, "error");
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
async function showResult(jobId) {
  currentJobId = jobId;

  const url = `${API_URL}/api/download/${jobId}`;
  
  try {
    const res = await fetch(`${API_URL}/api/status/${jobId}`);
    const status = await res.json();

    const audioContainer = document.getElementById("audioContainer");
    const videoContainer = document.getElementById("videoContainer");
    const resultTitle = document.getElementById("resultTitle");
    const downloadBtn = document.getElementById("downloadBtn");

    if (status.audio_only) {
      audioContainer.style.display = "block";
      videoContainer.style.display = "none";
      resultTitle.innerHTML = '<i class="fas fa-volume-up"></i> Âm thanh đã lồng tiếng Việt';
      downloadBtn.innerHTML = '<i class="fas fa-download"></i> Tải audio';
      
      const resultAudio = document.getElementById("resultAudio");
      resultAudio.src = url;
      
      progressSection.style.display = "none";
      resultSection.style.display = "block";
    } else {
      audioContainer.style.display = "none";
      videoContainer.style.display = "block";
      resultTitle.innerHTML = '<i class="fas fa-play-circle"></i> Video đã lồng tiếng Việt';
      downloadBtn.innerHTML = '<i class="fas fa-download"></i> Tải video';
      
      resultVideo.src = url;
      resultVideo.onloadeddata = () => {
        progressSection.style.display = "none";
        resultSection.style.display = "block";
      };
    }
  } catch (err) {
    console.error("Error showing result:", err);
    // Fallback to video
    resultVideo.src = url;
    resultVideo.onloadeddata = () => {
      progressSection.style.display = "none";
      resultSection.style.display = "block";
    };
  }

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

// Render History on Page Load & Restore active session
document.addEventListener("DOMContentLoaded", () => {
  renderHistoryUI();
  
  // Restore selected course session if present
  const savedFolderId = localStorage.getItem("selectedCourseFolderId");
  const savedFolderName = localStorage.getItem("selectedCourseFolderName");
  if (savedFolderId) {
    console.log("Restoring active course study session:", savedFolderName);
    enterCourseMode(savedFolderId, savedFolderName);
  }
});

// ============================================
// COURSE STUDY MODE (SPLIT SCREEN & DIRECTORY TREE)
// ============================================
let activeStudyLessonId = null;

// Enter Course Study Mode
async function enterCourseMode(folderId, folderName) {
  // Hide standard main layout, show course layout
  document.querySelector(".main-layout").style.display = "none";
  document.getElementById("courseStudyLayout").style.display = "grid";
  
  // Set Course Name in sidebar
  document.getElementById("studyCourseName").textContent = folderName || "Khóa Học";
  
  // Persist course folder state
  localStorage.setItem("selectedCourseFolderId", folderId);
  localStorage.setItem("selectedCourseFolderName", folderName || "Khóa Học");
  
  // Show welcome screen, hide others
  document.getElementById("studyWelcomeView").style.display = "block";
  document.getElementById("studyProgressView").style.display = "none";
  document.getElementById("studyPlayerView").style.display = "none";
  
  const existingAlert = document.getElementById("studyErrorAlert");
  if (existingAlert) existingAlert.remove();

  try {
    const tree = await fetchCourseFolderTree(folderId, folderName);
    renderStudyLessonTree(tree);
  } catch (e) {
    console.error("Failed to load course tree:", e);
  }
}

document.getElementById("exitCourseModeBtn").addEventListener("click", () => {
  // Clear saved session
  localStorage.removeItem("selectedCourseFolderId");
  localStorage.removeItem("selectedCourseFolderName");
  localStorage.removeItem("selectedCourseLessonId");
  
  // Exit study mode, return to explorer
  document.getElementById("courseStudyLayout").style.display = "none";
  document.querySelector(".main-layout").style.display = "grid";
  
  // Refresh standard history sidebar
  renderHistoryUI();
});

// Fetch folder contents recursively (up to 2 levels: chapters -> lectures)
async function fetchCourseFolderTree(rootFolderId, rootFolderName) {
  const container = document.getElementById("studyLessonList");
  container.innerHTML = '<div class="explorer-loading"><i class="fas fa-spinner fa-spin"></i> Đang phân tích cấu trúc khóa học...</div>';

  try {
    const res = await fetch(`${API_URL}/api/drive/list?folder_id=${rootFolderId}`);
    if (!res.ok) throw new Error("Không thể đọc thư mục gốc");
    
    const rootData = await res.json();
    const rootFiles = rootData.files || [];
    
    const tree = {
      id: rootFolderId,
      name: rootFolderName,
      files: [],
      subfolders: []
    };
    
    for (const file of rootFiles) {
      const isShortcut = file.mimeType === "application/vnd.google-apps.shortcut";
      const targetMimeType = isShortcut && file.shortcutDetails ? file.shortcutDetails.targetMimeType : file.mimeType;
      const targetId = isShortcut && file.shortcutDetails ? file.shortcutDetails.targetId : file.id;
      
      if (targetMimeType === "application/vnd.google-apps.folder") {
        tree.subfolders.push({
          id: targetId,
          name: file.name
        });
      } else {
        tree.files.push(file);
      }
    }
    
    return tree;
  } catch (error) {
    container.innerHTML = `<div class="history-empty" style="color: var(--error);">❌ Lỗi: ${error.message}</div>`;
    throw error;
  }
}

// Format duration from milliseconds to mm:ss or hh:mm:ss
function formatDuration(millis) {
  if (!millis) return "";
  const totalSeconds = Math.floor(parseInt(millis, 10) / 1000);
  if (isNaN(totalSeconds) || totalSeconds <= 0) return "";
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

// Format file size in bytes to MB/GB
function formatFileSize(bytes) {
  if (!bytes) return "";
  const b = parseInt(bytes, 10);
  if (isNaN(b) || b <= 0) return "";
  const mb = b / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(1)} GB`;
  }
  return `${mb.toFixed(1)} MB`;
}

// Render Table of Contents (Mục lục)
// Global pagination state for Course chapters
let currentCourseSubfolders = [];
let loadedSubfoldersCount = 0;

function renderFilesToContainer(files, parentElement, isSubfolder = false) {
  const { pairs } = matchVideosAndSrts(files);
  const history = getHistory();
  
  if (pairs.length === 0) {
    if (!isSubfolder) {
      parentElement.innerHTML = '<div class="history-empty">Chưa có bài học nào trực tiếp trong thư mục này.</div>';
    }
    return;
  }
  
  pairs.forEach(pair => {
    const matchedJob = history.find(h => 
      h.videoId === pair.video.id || 
      h.videoName === pair.video.name || 
      h.name === pair.video.name || 
      h.name === pair.video.name.substring(0, pair.video.name.lastIndexOf('.'))
    );
    
    let statusText = "Chưa học";
    let iconClass = "fa-circle-play";
    let statusClass = "";
    
    if (matchedJob) {
      if (matchedJob.status === "completed") {
        statusText = "Đã dịch";
        iconClass = "fa-circle-check";
        statusClass = "completed";
      } else if (matchedJob.status === "processing") {
        statusText = "Đang dịch...";
        iconClass = "fa-spinner fa-spin";
        statusClass = "processing";
      } else if (matchedJob.status === "error") {
        statusText = "Lỗi dịch thuật";
        iconClass = "fa-circle-exclamation";
        statusClass = "error";
      }
    }
    
    const savedLessonId = localStorage.getItem("selectedCourseLessonId");
    const isActive = (activeStudyLessonId === pair.video.id || (!activeStudyLessonId && savedLessonId === pair.video.id)) ? "active" : "";
    const item = document.createElement("div");
    item.className = `lesson-item ${isActive} ${statusClass}`;
    item.setAttribute("data-video-id", pair.video.id);

    if (!activeStudyLessonId && savedLessonId === pair.video.id) {
      activeStudyLessonId = pair.video.id;
      if (matchedJob && (matchedJob.status === "completed" || matchedJob.status === "processing")) {
        setTimeout(() => {
          item.click();
        }, 150);
      }
    }
    
    const durationMillis = pair.video.videoMediaMetadata?.durationMillis;
    let durationSpan = "";
    if (durationMillis) {
      durationSpan = `<span class="lesson-item-duration" title="Thời lượng video"><i class="far fa-clock"></i> ${formatDuration(durationMillis)}</span>`;
    } else if (pair.video.size) {
      durationSpan = `<span class="lesson-item-duration" title="Dung lượng file"><i class="fas fa-database"></i> ${formatFileSize(pair.video.size)}</span>`;
    }

    // Render subtitle (CC) badges
    let srtBadgesHtml = "";
    if (pair.availableSrts && pair.availableSrts.length > 0) {
      pair.availableSrts.forEach(srt => {
        const srtNameLower = srt.name.toLowerCase();
        let langLabel = "CC";
        let badgeClass = "badge-srt-generic";
        
        if (srtNameLower.includes("_vi") || srtNameLower.includes("_vn") || srtNameLower.includes("vi.srt") || srtNameLower.includes("vn.srt")) {
          langLabel = "VI";
          badgeClass = "badge-srt-vi";
        } else if (srtNameLower.includes("_en") || srtNameLower.includes("en.srt")) {
          langLabel = "EN";
          badgeClass = "badge-srt-en";
        }
        
        srtBadgesHtml += `<span class="srt-badge ${badgeClass}" title="Phụ đề có sẵn: ${srt.name}">${langLabel}</span>`;
      });
    }

    const cleanName = pair.video.name.substring(0, pair.video.name.lastIndexOf('.')) || pair.video.name;
    
    item.innerHTML = `
      <i class="fas ${iconClass} lesson-item-icon"></i>
      <div class="lesson-item-details" style="flex: 1; display: flex; flex-direction: column;">
        <span class="lesson-item-title" title="${pair.video.name}">${cleanName}</span>
        <div style="display: flex; align-items: center; justify-content: space-between; margin-top: 4px;">
          <span class="lesson-item-status">${statusText}</span>
          <div style="display: flex; align-items: center; gap: 6px;">
            <div class="srt-badges-container" style="display: inline-flex; gap: 3px;">
              ${srtBadgesHtml}
            </div>
            ${durationSpan}
          </div>
        </div>
      </div>
    `;
    
    item.addEventListener("click", () => {
      document.querySelectorAll(".lesson-item").forEach(el => el.classList.remove("active"));
      item.classList.add("active");
      activeStudyLessonId = pair.video.id;
      localStorage.setItem("selectedCourseLessonId", pair.video.id);
      
      const latestHistory = getHistory();
      const job = latestHistory.find(h => 
        h.videoId === pair.video.id || 
        h.videoName === pair.video.name || 
        h.name === pair.video.name || 
        h.name === pair.video.name.substring(0, pair.video.name.lastIndexOf('.'))
      );
      
      const existingAlert = document.getElementById("studyErrorAlert");
      if (existingAlert) existingAlert.remove();
      
      if (job) {
        if (job.status === "completed") {
          showStudyResult(job.id);
        } else if (job.status === "processing") {
          document.getElementById("studyWelcomeView").style.display = "none";
          document.getElementById("studyPlayerView").style.display = "none";
          document.getElementById("studyProgressView").style.display = "block";
          connectStudySSE(job.id, item);
        } else {
          showStudyResult(job.id);
        }
      } else {
        if (!pair.srt) {
          showToast(`Không tìm thấy phụ đề .srt cho video "${pair.video.name}"`, "error");
          return;
        }
        if (confirm(`Bài học "${cleanName}" chưa được dịch lồng tiếng. Bạn có muốn bắt đầu chuyển đổi tự động bằng phụ đề "${pair.srt.name}"?`)) {
          startStudyLessonProcessing(pair.video.id, pair.video.name, pair.srt.id, pair.srt.name, item);
        }
      }
    });
    
    parentElement.appendChild(item);
  });
}

// Render Table of Contents (Mục lục)
function renderStudyLessonTree(tree) {
  const container = document.getElementById("studyLessonList");
  container.innerHTML = "";
  
  // Render root level videos first
  const rootFilesContainer = document.createElement("div");
  rootFilesContainer.className = "root-files-container";
  container.appendChild(rootFilesContainer);
  renderFilesToContainer(tree.files, rootFilesContainer, false);
  
  // Set up subfolders for pagination
  currentCourseSubfolders = tree.subfolders || [];
  loadedSubfoldersCount = 0;
  
  // Create folders container
  const foldersContainer = document.createElement("div");
  foldersContainer.id = "studyFoldersContainer";
  container.appendChild(foldersContainer);
  
  // Create show-more button container
  const showMoreContainer = document.createElement("div");
  showMoreContainer.id = "studyShowMoreContainer";
  showMoreContainer.style.cssText = "text-align: center; margin: 15px 0;";
  container.appendChild(showMoreContainer);
  
  // Load first batch
  loadNextSubfoldersBatch();
}

async function loadNextSubfoldersBatch() {
  const foldersContainer = document.getElementById("studyFoldersContainer");
  const showMoreContainer = document.getElementById("studyShowMoreContainer");
  if (!foldersContainer || !showMoreContainer) return;
  
  // Only load exactly 1 subfolder at a time
  if (loadedSubfoldersCount >= currentCourseSubfolders.length) {
    showMoreContainer.innerHTML = "";
    return;
  }

  // Show loading indicator
  showMoreContainer.innerHTML = '<span class="explorer-loading" style="font-size: 0.9rem;"><i class="fas fa-spinner fa-spin"></i> Đang tải chương...</span>';
  
  const sub = currentCourseSubfolders[loadedSubfoldersCount];
  
  let subFiles = [];
  try {
    const subRes = await fetch(`${API_URL}/api/drive/list?folder_id=${sub.id}`);
    if (subRes.ok) {
      const subData = await subRes.json();
      subFiles = subData.files || [];
    }
  } catch (e) {
    console.error("Failed to fetch subfolder:", sub.name, e);
  }

  const loadedFolders = [{ id: sub.id, name: sub.name, files: subFiles }];
  
  loadedFolders.forEach(sub => {
    const hasVideos = sub.files.some(f => {
      const isShortcut = f.mimeType === "application/vnd.google-apps.shortcut";
      const targetMimeType = isShortcut && f.shortcutDetails ? f.shortcutDetails.targetMimeType : f.mimeType;
      return targetMimeType && targetMimeType.startsWith("video/");
    });
    if (!hasVideos) return;
    
    const folderNode = document.createElement("div");
    folderNode.className = "folder-node";
    folderNode.style.marginBottom = "8px";
    
    const folderTitle = document.createElement("div");
    folderTitle.className = "folder-node-title";
    folderTitle.innerHTML = `
      <i class="fas fa-folder-open folder-icon"></i>
      <span class="folder-name-text" title="${sub.name}">${sub.name}</span>
      <i class="fas fa-chevron-down fold-arrow"></i>
    `;
    
    const lessonsContainer = document.createElement("div");
    lessonsContainer.className = "folder-node-lessons";
    
    folderTitle.addEventListener("click", () => {
      const isCollapsed = lessonsContainer.style.display === "none";
      lessonsContainer.style.display = isCollapsed ? "flex" : "none";
      folderTitle.querySelector(".fold-arrow").style.transform = isCollapsed ? "rotate(0deg)" : "rotate(-90deg)";
      folderTitle.querySelector(".folder-icon").className = isCollapsed ? "fas fa-folder-open folder-icon" : "fas fa-folder folder-icon";
    });
    
    folderNode.appendChild(folderTitle);
    folderNode.appendChild(lessonsContainer);
    foldersContainer.appendChild(folderNode);
    
    renderFilesToContainer(sub.files, lessonsContainer, true);
  });
  
  loadedSubfoldersCount += 1;
  
  if (loadedSubfoldersCount < currentCourseSubfolders.length) {
    const remaining = currentCourseSubfolders.length - loadedSubfoldersCount;
    showMoreContainer.innerHTML = `
      <button id="studyShowMoreBtn" class="btn-primary" style="padding: 6px 16px; font-size: 0.85rem; border-radius: 20px;">
        <i class="fas fa-plus-circle"></i> Tải chương tiếp theo (còn ${remaining} chương)
      </button>
    `;
    document.getElementById("studyShowMoreBtn").addEventListener("click", loadNextSubfoldersBatch);
  } else {
    showMoreContainer.innerHTML = "";
  }
}

// Automatically start translating and processing a lesson
async function startStudyLessonProcessing(videoId, videoName, srtId, srtName, itemElement) {
  document.getElementById("studyWelcomeView").style.display = "none";
  document.getElementById("studyPlayerView").style.display = "none";
  document.getElementById("studyProgressView").style.display = "block";
  
  const stepsList = document.getElementById("studyProgressSteps");
  if (stepsList) {
    stepsList.querySelectorAll(".step").forEach(s => {
      s.className = "step";
      s.style.opacity = "0.5";
    });
  }
  
  const fill = document.getElementById("studyProgressFill");
  const percentText = document.getElementById("studyProgressPercent");
  const messageText = document.getElementById("studyProgressMessage");
  
  if (fill) fill.style.width = "0%";
  if (percentText) percentText.textContent = "0%";
  if (messageText) messageText.textContent = "Khởi tạo kết nối Google Drive...";

  const audioOnly = document.getElementById("audioOnlyToggle").checked;
  const jobName = videoName || "Dự án Khóa Học";
  
  try {
    const response = await fetch(`${API_URL}/api/drive/process`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        video_id_or_url: videoId,
        srt_id_or_url: srtId,
        source_type: "explorer",
        audio_only: audioOnly
      })
    });
    
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || "Không thể gửi yêu cầu lồng tiếng.");
    }
    
    const data = await response.json();
    const jobId = data.job_id;
    
    addJobToHistory(jobId, jobName, audioOnly, videoId, videoName, srtId, srtName);
    
    connectStudySSE(jobId, itemElement);
  } catch (err) {
    showStudyError(err.message);
  }
}

// SSE Connection for Study Mode
let currentStudyJobId = null;

function connectStudySSE(jobId, lessonItemElement) {
  currentStudyJobId = jobId;
  const evt = new EventSource(`${API_URL}/events/${jobId}`);
  
  if (lessonItemElement) {
    lessonItemElement.className = "lesson-item active processing";
    lessonItemElement.querySelector(".lesson-item-status").textContent = "Đang lồng tiếng...";
    lessonItemElement.querySelector(".lesson-item-icon").className = "fas fa-spinner fa-spin lesson-item-icon";
  }

  evt.onmessage = (event) => {
    const data = JSON.parse(event.data);
    updateStudyProgress(data);

    if (data.status === "completed") {
      evt.close();
      updateJobStatusInHistory(jobId, "completed");
      
      if (lessonItemElement) {
        lessonItemElement.className = "lesson-item active completed";
        lessonItemElement.querySelector(".lesson-item-status").textContent = "Đã dịch";
        lessonItemElement.querySelector(".lesson-item-icon").className = "fas fa-circle-check lesson-item-icon";
      }
      
      showStudyResult(jobId);
    }

    if (data.status === "error") {
      evt.close();
      updateJobStatusInHistory(jobId, "error");
      
      if (lessonItemElement) {
        lessonItemElement.className = "lesson-item active error";
        lessonItemElement.querySelector(".lesson-item-status").textContent = "Lỗi lồng tiếng";
        lessonItemElement.querySelector(".lesson-item-icon").className = "fas fa-circle-exclamation lesson-item-icon";
      }
      
      showStudyError(data.message);
    }
  };

  evt.onerror = () => {
    console.warn("Study SSE connection issue.");
  };
}

function updateStudyProgress(data) {
  const { percent, message } = data;
  const fill = document.getElementById("studyProgressFill");
  const percentText = document.getElementById("studyProgressPercent");
  const messageText = document.getElementById("studyProgressMessage");
  
  if (fill) fill.style.width = `${percent}%`;
  if (percentText) percentText.textContent = `${percent}%`;
  if (messageText) messageText.textContent = message;

  const stepMap = {
    10: "parse",
    20: "rewrite",
    40: "tts",
    70: "audio",
    85: "merge",
  };

  const stepsList = document.getElementById("studyProgressSteps");
  if (!stepsList) return;

  Object.entries(stepMap).forEach(([threshold, stepName]) => {
    const step = stepsList.querySelector(`[data-step="${stepName}"]`);
    if (!step) return;

    if (percent >= threshold) {
      step.classList.remove("active");
      step.classList.add("completed");
      step.style.opacity = "1";
    } else if (percent >= threshold - 10) {
      step.classList.add("active");
      step.style.opacity = "1";
    }
  });
}

// Show Study Result Player & AI notes
async function showStudyResult(jobId) {
  currentStudyJobId = jobId;
  const url = `${API_URL}/api/download/${jobId}`;
  
  document.getElementById("studyWelcomeView").style.display = "none";
  document.getElementById("studyProgressView").style.display = "none";
  document.getElementById("studyPlayerView").style.display = "block";
  
  try {
    const res = await fetch(`${API_URL}/api/status/${jobId}`);
    const status = await res.json();

    const audioContainer = document.getElementById("studyAudioContainer");
    const videoContainer = document.getElementById("studyVideoContainer");
    const playerTitle = document.getElementById("studyPlayerTitle");
    const downloadBtn = document.getElementById("studyDownloadBtn");
    
    const resultVideo = document.getElementById("studyResultVideo");
    const resultAudio = document.getElementById("studyResultAudio");

    if (status.audio_only) {
      audioContainer.style.display = "block";
      videoContainer.style.display = "none";
      playerTitle.innerHTML = '<i class="fas fa-volume-up"></i> Âm thanh bài học (Lồng tiếng Việt)';
      downloadBtn.innerHTML = '<i class="fas fa-download"></i> Tải audio';
      resultAudio.src = url;
    } else {
      audioContainer.style.display = "none";
      videoContainer.style.display = "block";
      playerTitle.innerHTML = '<i class="fas fa-play-circle"></i> Video bài học (Lồng tiếng Việt)';
      downloadBtn.innerHTML = '<i class="fas fa-download"></i> Tải video';
      resultVideo.src = url;
    }
    
    downloadBtn.onclick = () => window.open(url, "_blank");
  } catch (err) {
    console.error("Error loading study lesson details:", err);
  }

  // Reset/clear learning notes content in study view
  const learnContent = document.getElementById("studyLearningContent");
  learnContent.innerHTML = "";
  
  const learnBtn = document.getElementById("studyLearnBtn");
  learnBtn.onclick = async () => {
    learnContent.innerHTML = '<div class="loading">⏳ Đang phân tích nội dung video bằng AI...</div>';
    try {
      const res = await fetch(`${API_URL}/api/learn/${jobId}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Không thể phân tích.");
      }
      const data = await res.json();
      renderStudyLearningUI(data);
    } catch (e) {
      learnContent.innerHTML = `<p class="loading">❌ Lỗi: ${e.message}</p>`;
    }
  };
}

function renderStudyLearningUI(data) {
  const reviewPoints = (data.review_points || []).map(p => `<p>• ${p}</p>`).join("");
  const highlights = (data.highlights || []).map(p => `<p>⚡ ${p}</p>`).join("");
  const itTerms = (data.it_terms || []).map(t => `
    <div class="term-card">
      <strong>${t.term}</strong>
      <p><b>Định nghĩa:</b> ${t.definition}</p>
      <p><b>Ví dụ:</b> ${t.example}</p>
    </div>
  `).join("");

  const basicQuestions = (data.interview_questions?.basic || []).map(q => `<li>${q}</li>`).join("");
  const intermediateQuestions = (data.interview_questions?.intermediate || []).map(q => `<li>${q}</li>`).join("");
  const advancedQuestions = (data.interview_questions?.advanced || []).map(q => `<li>${q}</li>`).join("");

  document.getElementById("studyLearningContent").innerHTML = `
    <div class="learning-block">
      <h4>Summary</h4>
      <div class="learning-list"><p>${data.summary || "Không có dữ liệu."}</p></div>
    </div>
    <div class="learning-block">
      <h4>Nội dung cần ôn</h4>
      <div class="learning-list">${reviewPoints || "<p>Không có dữ liệu.</p>"}</div>
    </div>
    <div class="learning-block">
      <h4>Highlight quan trọng</h4>
      <div class="learning-list">${highlights || "<p>Không có dữ liệu.</p>"}</div>
    </div>
    <div class="learning-block">
      <h4>Thuật ngữ IT</h4>
      ${itTerms || "<p class='loading'>Không có.</p>"}
    </div>
  `;
}

function showStudyError(msg) {
  document.getElementById("studyWelcomeView").style.display = "none";
  document.getElementById("studyProgressView").style.display = "none";
  document.getElementById("studyPlayerView").style.display = "none";
  
  const errorContainer = document.createElement("div");
  errorContainer.id = "studyErrorAlert";
  errorContainer.className = "card error-card";
  errorContainer.style.textAlign = "center";
  errorContainer.innerHTML = `
    <i class="fas fa-exclamation-triangle error-icon" style="font-size: 3rem; color: var(--error); display: block; margin: 0 auto 1rem auto;"></i>
    <h2>Lỗi xử lý bài học</h2>
    <p>${msg}</p>
    <button class="btn-primary" style="margin-top: 1rem;" onclick="this.parentElement.remove(); document.getElementById('studyWelcomeView').style.display='block';">Quay lại</button>
  `;
  document.querySelector(".course-study-main").appendChild(errorContainer);
}

