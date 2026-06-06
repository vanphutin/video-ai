/**
 * Drive Component - Google Drive Explorer & Link-based processing
 */

import apiService from "../services/apiService.js";
import jobService from "../services/jobService.js";
import storageService from "../services/storageService.js";
import { showToast } from "../utils/ui.js";
import { showJobConfirmation, getEngineLabel, getVoiceLabel } from "../utils/confirmModal.js";
import { extractDriveFileId } from "../utils/helpers.js";
import queueService from "../services/queueService.js";

export class DriveComponent {
  constructor() {
    this.authenticated = false;
    this.hasCredentials = false;
    this.currentFolderId = "root";
    this.breadcrumbs = [{ id: "root", name: "My Drive" }];
    this.selectedVideoId = null;
    this.selectedVideoName = null;
    this.selectedSrtId = null;
    this.selectedSrtName = null;
    this.allFiles = [];
    this.init();
  }

  init() {
    this.checkDriveStatus();
    this.setupSubTabs();
    this.setupLinkForm();
    window.addEventListener("vidlearn:exitCourseMode", () => {
      const storedFolderId = storageService.getItem("vidlearn_drive_folder_id") || "root";
      this.loadFolder(storedFolderId);
    });
  }

  // ─── Auth ────────────────────────────────────────────────────────────────

  async checkDriveStatus() {
    try {
      const status = await apiService.getDriveStatus();
      this.authenticated = status.authenticated;
      this.hasCredentials = status.has_credentials;
      this.renderExplorerState();
    } catch (err) {
      console.error("Drive status error:", err);
    }
  }

  renderExplorerState() {
    const noCreds = document.getElementById("driveNoCreds");
    const loginRequired = document.getElementById("driveLoginRequired");
    const explorer = document.getElementById("driveExplorer");

    if (!this.hasCredentials) {
      this._show(noCreds);
      this._hide(loginRequired);
      this._hide(explorer);
      return;
    }

    if (!this.authenticated) {
      this._hide(noCreds);
      this._show(loginRequired);
      this._hide(explorer);
      this._setupLoginBtn();
      return;
    }

    this._hide(noCreds);
    this._hide(loginRequired);
    this._show(explorer);
    this._setupLogoutBtn();

    const storedFolderId = storageService.getItem("vidlearn_drive_folder_id");
    const storedBreadcrumbs = storageService.getItem("vidlearn_drive_breadcrumbs");
    if (storedFolderId && storedBreadcrumbs) {
      try {
        this.breadcrumbs = JSON.parse(storedBreadcrumbs);
        
        // Skip background folder file listing on startup if we are in course mode
        const inCourseMode = storageService.getItem("vidlearn_course_mode") === "true";
        if (!inCourseMode) {
          this.loadFolder(storedFolderId);
        } else {
          console.log("[DriveComponent] Skipping startup loadFolder because we are in course study mode.");
        }
      } catch (err) {
        this.loadFolder("root");
      }
    } else {
      this.loadFolder("root");
    }
  }

  _setupLoginBtn() {
    const btn = document.getElementById("driveLoginBtn");
    if (btn && !btn._bound) {
      btn._bound = true;
      btn.addEventListener("click", () => this.authenticate());
    }
  }

  _setupLogoutBtn() {
    const btn = document.getElementById("driveLogoutBtn");
    if (btn && !btn._bound) {
      btn._bound = true;
      btn.addEventListener("click", () => this.logout());
    }
  }

  async authenticate() {
    try {
      const { auth_url } = await apiService.getAuthUrl();
      const win = window.open(auth_url, "driveAuth", "width=600,height=700");

      // Poll until window closes
      const poll = setInterval(async () => {
        if (win && win.closed) {
          clearInterval(poll);
          await this.checkDriveStatus();
        }
      }, 1000);
    } catch (err) {
      showToast("Lỗi xác thực: " + err.message, "error");
    }
  }

  async logout() {
    try {
      await apiService.logoutDrive();
      this.authenticated = false;
      this.selectedVideoId = null;
      this.selectedSrtId = null;
      storageService.removeItem("vidlearn_drive_folder_id");
      storageService.removeItem("vidlearn_drive_breadcrumbs");
      this.renderExplorerState();
      showToast("Đã đăng xuất khỏi Google Drive", "success");
    } catch (err) {
      showToast("Lỗi đăng xuất: " + err.message, "error");
    }
  }

  // ─── Explorer ────────────────────────────────────────────────────────────

  async loadFolder(folderId, folderName) {
    this.currentFolderId = folderId;
    this.selectedVideoId = null;
    this.selectedVideoName = null;
    this.selectedSrtId = null;
    this.selectedSrtName = null;
    this._updateSelectedSummary();
    this._hideDashboard();
    this._updateStartBtn();

    // Update breadcrumbs
    if (folderId === "root") {
      this.breadcrumbs = [{ id: "root", name: "My Drive" }];
    } else {
      const exists = this.breadcrumbs.find((b) => b.id === folderId);
      if (!exists) {
        this.breadcrumbs.push({ id: folderId, name: folderName || folderId });
      } else {
        // Trim back to this crumb
        const idx = this.breadcrumbs.indexOf(exists);
        this.breadcrumbs = this.breadcrumbs.slice(0, idx + 1);
      }
    }
    
    storageService.setItem("vidlearn_drive_folder_id", folderId);
    storageService.setItem("vidlearn_drive_breadcrumbs", JSON.stringify(this.breadcrumbs));

    this._renderBreadcrumbs();

    const loading = document.getElementById("explorerLoading");
    const list = document.getElementById("explorerList");
    this._show(loading);
    if (list) list.innerHTML = "";

    try {
      const data = await apiService.listDriveFiles(folderId);
      this.allFiles = data.files || [];
      this._renderFileList(this.allFiles);

      // Auto-match and show dashboard or auto-enter course mode if folder is a course
      const subfolders = this.allFiles.filter((f) => f.mimeType === "application/vnd.google-apps.folder");
      const videos = this.allFiles.filter((f) => this._isVideo(f));
      const srts = this.allFiles.filter((f) => this._isSrt(f));
      const cName = folderName || this.breadcrumbs.at(-1)?.name || "";

      if (videos.length > 0 && srts.length > 0) {
        this._enterCourseMode(videos, srts, cName);
        return;
      } else if (subfolders.length > 0 && folderId !== "root") {
        apiService.scanCourse(folderId, 0, 1)
          .then((res) => {
            if (res.total_chapters > 0 && res.chapters && res.chapters.length > 0) {
              this._enterCourseMode([], [], cName);
            }
          })
          .catch((err) => {
            console.log("Not a course folder or error scanning:", err);
          });
      }
    } catch (err) {
      showToast("Lỗi tải Drive: " + err.message, "error");
    } finally {
      this._hide(loading);
    }
  }

  _renderBreadcrumbs() {
    const container = document.getElementById("driveBreadcrumbs");
    if (!container) return;
    container.innerHTML = this.breadcrumbs
      .map(
        (crumb, i) => `
        <span class="breadcrumb-item" data-folder-id="${crumb.id}" data-folder-name="${crumb.name}">
          ${i === 0 ? '<i class="fab fa-google-drive"></i>' : ""} ${crumb.name}
        </span>`
      )
      .join("");

    container.querySelectorAll(".breadcrumb-item").forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.dataset.folderId;
        const name = el.dataset.folderName;
        // Trim breadcrumbs back to clicked
        const idx = this.breadcrumbs.findIndex((b) => b.id === id);
        if (idx >= 0) this.breadcrumbs = this.breadcrumbs.slice(0, idx + 1);
        this.loadFolder(id, name);
      });
    });
  }

  _renderFileList(files) {
    const list = document.getElementById("explorerList");
    if (!list) return;

    // Chỉ hiển thị thư mục, tệp video và tệp phụ đề (.srt)
    const filteredFiles = files.filter((f) => {
      const isFolder = f.mimeType === "application/vnd.google-apps.folder";
      const isVideo = this._isVideo(f);
      const isSrt = this._isSrt(f);
      return isFolder || isVideo || isSrt;
    });

    if (!filteredFiles.length) {
      list.innerHTML = `<div style="padding:2rem;text-align:center;color:var(--text-muted);font-size:.88rem">Thư mục không có video hoặc phụ đề phù hợp</div>`;
      return;
    }

    list.innerHTML = filteredFiles
      .map((f) => {
        const isFolder = f.mimeType === "application/vnd.google-apps.folder";
        const isVideo = this._isVideo(f);
        const isSrt = this._isSrt(f);

        const iconClass = isFolder ? "folder fa-folder" : isVideo ? "video fa-video" : isSrt ? "srt fa-file-lines" : "file fa-file";
        const duration = this._formatDuration(f.videoMediaMetadata?.durationMillis);

        const actionBtns = !isFolder
          ? `<div class="item-actions">
              ${isVideo ? `<button class="btn-select video-select" data-id="${f.id}" data-name="${this._esc(f.name)}"><i class="fas fa-video"></i> Video</button>` : ""}
              ${isSrt ? `<button class="btn-select srt-select" data-id="${f.id}" data-name="${this._esc(f.name)}"><i class="fas fa-file-lines"></i> Phụ đề</button>` : ""}
            </div>`
          : "";

        return `
          <div class="explorer-item ${isFolder ? "is-folder" : ""}" data-id="${f.id}" data-name="${this._esc(f.name)}" data-type="${isFolder ? "folder" : isVideo ? "video" : isSrt ? "srt" : "file"}">
            <div class="item-left">
              <i class="fas ${iconClass} item-icon"></i>
              <span class="item-name">${this._esc(f.name)}</span>
              ${duration ? `<span style="font-size:.72rem;color:var(--text-muted);margin-left:4px">${duration}</span>` : ""}
            </div>
            ${actionBtns}
          </div>`;
      })
      .join("");

    // Folder click → navigate or enter course mode
    list.querySelectorAll(".explorer-item.is-folder").forEach((el) => {
      el.addEventListener("click", async () => {
        const id = el.dataset.id;
        const name = el.dataset.name;

        const icon = el.querySelector(".item-icon");
        const originalClass = icon ? icon.className : "";
        if (icon) {
          icon.className = "fas fa-spinner fa-spin item-icon";
        }

        try {
          const res = await apiService.scanCourse(id, 0, 1);
          if (res.total_chapters > 0 && res.chapters && res.chapters.length > 0) {
            if (icon) icon.className = originalClass;
            this._enterCourseModeForFolder(id, name);
            return;
          }
        } catch (err) {
          console.log("Course folder check skipped:", err);
        }

        if (icon) icon.className = originalClass;
        this.loadFolder(id, name);
      });
    });

    // Video select
    list.querySelectorAll(".btn-select.video-select").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this._selectVideo(btn.dataset.id, btn.dataset.name);
      });
    });

    // SRT select
    list.querySelectorAll(".btn-select.srt-select").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this._selectSrt(btn.dataset.id, btn.dataset.name);
      });
    });
  }

  _selectVideo(id, name) {
    this.selectedVideoId = id;
    this.selectedVideoName = name;
    // Update active state
    document.querySelectorAll(".btn-select.video-select").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(`.btn-select.video-select[data-id="${id}"]`).forEach((b) => b.classList.add("active"));
    this._updateSelectedSummary();
    this._updateStartBtn();
  }

  _selectSrt(id, name) {
    this.selectedSrtId = id;
    this.selectedSrtName = name;
    document.querySelectorAll(".btn-select.srt-select").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(`.btn-select.srt-select[data-id="${id}"]`).forEach((b) => b.classList.add("active"));
    this._updateSelectedSummary();
    this._updateStartBtn();
  }

  _updateSelectedSummary() {
    const videoEl = document.getElementById("selectedDriveVideoName");
    const srtEl = document.getElementById("selectedDriveSrtName");
    if (videoEl) videoEl.textContent = this.selectedVideoName || "Chưa chọn file video";
    if (srtEl) srtEl.textContent = this.selectedSrtName || "Chưa chọn file phụ đề";
  }

  // ─── Course Dashboard ─────────────────────────────────────────────────────

  _renderCourseDashboard(videos, srts, folderName) {
    const section = document.getElementById("courseDashboardSection");
    const nameEl = document.getElementById("courseDashboardFolderName");
    const tbody = document.getElementById("courseDashboardList");
    if (!section || !tbody) return;

    if (nameEl) nameEl.textContent = folderName;

    const rows = videos.map((video) => {
      const matched = this._findMatchingSrt(video.name, srts);
      const videoEsc = this._esc(video.name);
      const srtOptions = srts
        .map((s) => `<option value="${s.id}" ${matched?.id === s.id ? "selected" : ""}>${this._esc(s.name)}</option>`)
        .join("");

      return `
        <tr data-video-id="${video.id}" data-video-name="${videoEsc}">
          <td title="${videoEsc}">${this._truncate(video.name, 35)}</td>
          <td><span class="badge-matched"><i class="fas fa-check"></i> Có</span></td>
          <td>
            ${
              matched
                ? `<select class="srt-dropdown">
                    <option value="">-- Không dùng SRT --</option>
                    ${srtOptions}
                   </select>`
                : `<span class="badge-missing"><i class="fas fa-times"></i> Thiếu</span>`
            }
          </td>
          <td>
            <button class="btn-select-pair" data-video-id="${video.id}" data-video-name="${videoEsc}" data-srt-id="${matched?.id || ""}" data-srt-name="${this._esc(matched?.name || "")}">
              Chọn
            </button>
          </td>
        </tr>`;
    });

    tbody.innerHTML = rows.join("");

    // Sync dropdown changes to button data
    tbody.querySelectorAll("tr").forEach((row) => {
      const dropdown = row.querySelector(".srt-dropdown");
      const btn = row.querySelector(".btn-select-pair");
      if (dropdown && btn) {
        dropdown.addEventListener("change", () => {
          const selected = srts.find((s) => s.id === dropdown.value);
          btn.dataset.srtId = selected?.id || "";
          btn.dataset.srtName = selected?.name || "";
        });
      }
    });

    // Select pair button
    tbody.querySelectorAll(".btn-select-pair").forEach((btn) => {
      btn.addEventListener("click", () => {
        const vid = btn.dataset.videoId;
        const vname = btn.dataset.videoName;
        const sid = btn.dataset.srtId;
        const sname = btn.dataset.srtName;

        if (!vid) return showToast("Thiếu file video", "error");

        tbody.querySelectorAll("tr.active").forEach((r) => r.classList.remove("active"));
        btn.closest("tr").classList.add("active");

        this._selectVideo(vid, vname);
        if (sid) this._selectSrt(sid, sname);
        showToast(`Đã chọn: ${this._truncate(vname, 30)}`, "success");
      });
    });

    // Enter course mode button
    const enterBtn = document.getElementById("enterCourseModeBtn");
    if (enterBtn) {
      enterBtn.onclick = () => this._enterCourseMode(videos, srts, folderName);
    }

    this._show(section);
  }

  _hideDashboard() {
    const section = document.getElementById("courseDashboardSection");
    if (section) this._hide(section);
  }

  _findMatchingSrt(videoName, srts) {
    const base = videoName.replace(/\.[^.]+$/, "").toLowerCase();
    let best = null;
    let bestScore = 0;

    srts.forEach((srt) => {
      const srtBase = srt.name.replace(/\.srt$/i, "").toLowerCase();
      let score = 0;
      if (srtBase === base) score = 100;
      else if (srtBase.startsWith(base) || base.startsWith(srtBase)) score = 70;
      else if (srtBase.includes(base) || base.includes(srtBase)) score = 40;

      // Prefer Vietnamese SRT
      if (/_vi|_vn|\.vi\.|\.vn\./.test(srt.name.toLowerCase())) score += 20;

      if (score > bestScore) {
        bestScore = score;
        best = srt;
      }
    });

    return bestScore > 0 ? best : null;
  }

  _enterCourseMode(videos, srts, folderName) {
    this._enterCourseModeForFolder(this.currentFolderId, folderName);
  }

  _enterCourseModeForFolder(folderId, folderName) {
    // Dispatch custom event so app.js / main.js can handle course mode
    window.dispatchEvent(
      new CustomEvent("vidlearn:enterCourseMode", {
        detail: { folderName, folderId },
      })
    );
  }

  // ─── Link Form ────────────────────────────────────────────────────────────

  setupLinkForm() {
    // Handled inside setupSubTabs — keep method for clarity
  }

  // ─── Sub-tabs ─────────────────────────────────────────────────────────────

  setupSubTabs() {
    const subTabBtns = document.querySelectorAll(".sub-tab-btn");
    subTabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        subTabBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");

        const subtab = btn.dataset.subtab;
        storageService.setItem("vidlearn_active_subtab", subtab);
        document.querySelectorAll(".sub-tab-content").forEach((t) => (t.style.display = "none"));
        const el = document.getElementById(`sub-tab-${subtab}`);
        if (el) el.style.display = "block";

        // When switching to explore tab, re-check drive status
        if (subtab === "explore") this.checkDriveStatus();
      });
    });

    const savedSubtab = storageService.getItem("vidlearn_active_subtab");
    if (savedSubtab) {
      const btn = document.querySelector(`.sub-tab-btn[data-subtab="${savedSubtab}"]`);
      if (btn) btn.click();
    }

    // Start button (drive mode)
    const startBtn = document.getElementById("startBtn");
    if (startBtn) {
      startBtn.addEventListener("click", () => {
        const activeTab = document.querySelector(".tab-btn.active")?.dataset.tab;
        if (activeTab === "drive") this._handleDriveStart();
      });
    }

    // Watch link inputs to update start button
    ["driveVideoUrl", "driveSrtUrl"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", () => this._updateStartBtnFromLink());
    });
  }

  _updateStartBtnFromLink() {
    const activeTab = document.querySelector(".tab-btn.active")?.dataset.tab;
    if (activeTab !== "drive") return;
    const activeSubTab = document.querySelector(".sub-tab-btn.active")?.dataset.subtab;
    if (activeSubTab !== "link") return;

    const srtUrl = document.getElementById("driveSrtUrl")?.value.trim();
    const startBtn = document.getElementById("startBtn");
    if (startBtn) startBtn.disabled = !srtUrl;
  }

  _updateStartBtn() {
    const activeTab = document.querySelector(".tab-btn.active")?.dataset.tab;
    if (activeTab !== "drive") return;
    const activeSubTab = document.querySelector(".sub-tab-btn.active")?.dataset.subtab;
    const startBtn = document.getElementById("startBtn");
    if (!startBtn) return;

    if (activeSubTab === "explore") {
      // Need at least SRT selected; video optional if audio-only
      const audioOnly = document.getElementById("audioOnlyToggle")?.checked;
      startBtn.disabled = !this.selectedSrtId || (!audioOnly && !this.selectedVideoId);
    } else {
      const srtUrl = document.getElementById("driveSrtUrl")?.value.trim();
      startBtn.disabled = !srtUrl;
    }
  }

  async _handleDriveStart() {
    const activeSubTab = document.querySelector(".sub-tab-btn.active")?.dataset.subtab;
    const audioOnly = document.getElementById("audioOnlyToggle")?.checked || false;

    let videoIdOrUrl, srtIdOrUrl, sourceType;

    if (activeSubTab === "link") {
      videoIdOrUrl = document.getElementById("driveVideoUrl")?.value.trim() || "";
      srtIdOrUrl = document.getElementById("driveSrtUrl")?.value.trim();
      sourceType = "link";

      if (!srtIdOrUrl) return showToast("Vui lòng nhập link phụ đề", "error");
    } else {
      // Explorer mode
      if (!this.selectedSrtId) return showToast("Vui lòng chọn file phụ đề", "error");
      if (!audioOnly && !this.selectedVideoId) return showToast("Vui lòng chọn file video", "error");

      videoIdOrUrl = this.selectedVideoId || "";
      srtIdOrUrl = this.selectedSrtId;
      sourceType = "explorer";
    }

    const ttsEngineSelect = document.getElementById("globalTtsEngineSelect");
    const ttsEngine = ttsEngineSelect ? ttsEngineSelect.value : "edge";
    const ttsVoiceSelect = document.getElementById("globalTtsVoiceSelect");
    const ttsVoice = ttsVoiceSelect ? ttsVoiceSelect.value : null;

    // Build display names for summary
    const videoDisplay = activeSubTab === "link"
      ? (videoIdOrUrl || "(Chỉ audio)")
      : (this.selectedVideoName || "(Chỉ audio)");
    const srtDisplay = activeSubTab === "link"
      ? srtIdOrUrl
      : (this.selectedSrtName || srtIdOrUrl);

    // Show confirmation summary
    const confirmed = await showJobConfirmation([
      { icon: "fab fa-google-drive", label: "Nguồn", value: activeSubTab === "link" ? "Google Drive Link" : "Google Drive Explorer" },
      { icon: "fas fa-video", label: "Video", value: videoDisplay },
      { icon: "fas fa-file-lines", label: "Phụ đề (SRT)", value: srtDisplay },
      { icon: "fas fa-sliders", label: "Chế độ xuất", value: audioOnly ? "Chỉ Audio (Nhanh nhất)" : "Video + Audio đầy đủ" },
      { icon: "fas fa-microphone", label: "Công nghệ TTS", value: getEngineLabel(ttsEngine), highlight: true },
      { icon: "fas fa-comment-dots", label: "Giọng đọc AI", value: getVoiceLabel(ttsVoice), highlight: true },
    ]);

    if (!confirmed) return;

    const startBtn = document.getElementById("startBtn");
    if (startBtn) {
      startBtn.disabled = true;
      startBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang khởi tạo...';
    }

    try {
      const response = await apiService.processDriveFiles(videoIdOrUrl, srtIdOrUrl, sourceType, audioOnly, ttsEngine, ttsVoice);

      // Register the job to allow tracking and cancellation
      await jobService.startJob(response);

      storageService.addToHistory(response.job_id, {
        name: this.selectedSrtName || srtIdOrUrl.slice(-20) || "Drive job",
        audioOnly,
        videoId: videoIdOrUrl,
        srtId: srtIdOrUrl,
        ttsEngine: ttsEngine,
        ttsVoice: ttsVoice,
      });

      showToast("Bắt đầu xử lý từ Google Drive!", "success");

      // Dispatch event for main app to show progress
      window.dispatchEvent(new CustomEvent("vidlearn:jobStarted", { detail: { jobId: response.job_id } }));

      // Reset
      this.selectedVideoId = null;
      this.selectedVideoName = null;
      this.selectedSrtId = null;
      this.selectedSrtName = null;
      this._updateSelectedSummary();
      document.getElementById("driveVideoUrl") && (document.getElementById("driveVideoUrl").value = "");
      document.getElementById("driveSrtUrl") && (document.getElementById("driveSrtUrl").value = "");
    } catch (err) {
      showToast("Lỗi: " + err.message, "error");
    } finally {
      if (startBtn) {
        startBtn.disabled = false;
        startBtn.innerHTML = '<i class="fas fa-sparkles"></i> Bắt đầu tạo bài học AI';
      }
    }
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  _isVideo(f) {
    const mime = f.mimeType || "";
    const name = (f.name || "").toLowerCase();
    const targetMime = f.shortcutDetails?.targetMimeType || "";
    return (
      mime.startsWith("video/") ||
      targetMime.startsWith("video/") ||
      /\.(mp4|mkv|mov|avi|flv|wmv)$/.test(name)
    );
  }

  _isSrt(f) {
    const name = (f.name || "").toLowerCase();
    const mime = f.mimeType || "";
    const targetMime = f.shortcutDetails?.targetMimeType || "";
    return name.endsWith(".srt") || mime === "application/x-subrip" || targetMime === "application/x-subrip";
  }

  _formatDuration(ms) {
    if (!ms) return "";
    const total = Math.floor(Number(ms) / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  }

  _truncate(str, max) {
    return str.length > max ? str.slice(0, max) + "…" : str;
  }

  _esc(str) {
    return (str || "").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  _show(el) {
    if (el) el.style.display = "";
  }

  _hide(el) {
    if (el) el.style.display = "none";
  }

  async addToQueue() {
    const activeSubTab = document.querySelector(".sub-tab-btn.active")?.dataset.subtab;
    const audioOnly = document.getElementById("audioOnlyToggle")?.checked || false;

    let videoIdOrUrl, srtIdOrUrl, sourceType;

    if (activeSubTab === "link") {
      videoIdOrUrl = document.getElementById("driveVideoUrl")?.value.trim() || "";
      srtIdOrUrl = document.getElementById("driveSrtUrl")?.value.trim();
      sourceType = "link";

      if (!srtIdOrUrl) return showToast("Vui lòng nhập link phụ đề", "error");
    } else {
      // Explorer mode
      if (!this.selectedSrtId) return showToast("Vui lòng chọn file phụ đề", "error");
      if (!audioOnly && !this.selectedVideoId) return showToast("Vui lòng chọn file video", "error");

      videoIdOrUrl = this.selectedVideoId || "";
      srtIdOrUrl = this.selectedSrtId;
      sourceType = "explorer";
    }

    const ttsEngineSelect = document.getElementById("globalTtsEngineSelect");
    const ttsEngine = ttsEngineSelect ? ttsEngineSelect.value : "edge";
    const ttsVoiceSelect = document.getElementById("globalTtsVoiceSelect");
    const ttsVoice = ttsVoiceSelect ? ttsVoiceSelect.value : null;

    // Build display names for summary
    const videoDisplay = activeSubTab === "link"
      ? (videoIdOrUrl || "(Chỉ audio)")
      : (this.selectedVideoName || "(Chỉ audio)");
    const srtDisplay = activeSubTab === "link"
      ? srtIdOrUrl
      : (this.selectedSrtName || srtIdOrUrl);

    // Show confirmation summary
    const confirmed = await showJobConfirmation([
      { icon: "fab fa-google-drive", label: "Nguồn", value: activeSubTab === "link" ? "Google Drive Link" : "Google Drive Explorer" },
      { icon: "fas fa-video", label: "Video", value: videoDisplay },
      { icon: "fas fa-file-lines", label: "Phụ đề (SRT)", value: srtDisplay },
      { icon: "fas fa-sliders", label: "Chế độ xuất", value: audioOnly ? "Chỉ Audio (Nhanh nhất)" : "Video + Audio đầy đủ" },
      { icon: "fas fa-microphone", label: "Công nghệ TTS", value: getEngineLabel(ttsEngine), highlight: true },
      { icon: "fas fa-comment-dots", label: "Giọng đọc AI", value: getVoiceLabel(ttsVoice), highlight: true },
    ]);

    if (!confirmed) return;

    try {
      queueService.addToQueue({
        name: activeSubTab === "link" ? "Drive Link Job" : srtDisplay,
        type: "drive",
        videoId: videoIdOrUrl,
        srtId: srtIdOrUrl,
        audioOnly: audioOnly,
        ttsEngine: ttsEngine,
        ttsVoice: ttsVoice
      });

      showToast("Đã thêm vào hàng đợi!", "success");
      
      // Clear selection in explorer if not link tab
      if (activeSubTab !== "link") {
        this.selectedVideoId = null;
        this.selectedVideoName = null;
        this.selectedSrtId = null;
        this.selectedSrtName = null;
        document.querySelectorAll(".explorer-item").forEach(item => item.classList.remove("selected"));
        this._updateStartBtn();
      }
    } catch (error) {
      showToast("Lỗi thêm hàng đợi: " + error.message, "error");
    }
  }
}
