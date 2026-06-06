/**
 * Course Study Playlist Mode
 * Manages the full-screen study layout with chapter/lesson playlist
 * loaded lazily from a Google Drive parent folder.
 */

import apiService from "../services/apiService.js";
import { showToast } from "../utils/ui.js";
import queueService from "../services/queueService.js";
import storageService from "../services/storageService.js";

// Bind local references to server-backed storage service
const localStorage = storageService;

// ─── ProgressTracker ──────────────────────────────────────────────────────────

class ProgressTracker {
  constructor(folderId) {
    this.folderId = folderId;
    this.storageKey = `vidlearn_progress_${folderId}`;
    this._data = this.loadProgress();
  }

  loadProgress() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return this._emptyData();
      const parsed = JSON.parse(raw);
      if (parsed.version !== 1 || parsed.folderId !== this.folderId) {
        this._reset();
        return this._emptyData();
      }
      return parsed;
    } catch {
      this._reset();
      return this._emptyData();
    }
  }

  _emptyData() {
    return { version: 1, folderId: this.folderId, lessons: {} };
  }

  _reset() {
    try { localStorage.removeItem(this.storageKey); } catch {}
  }

  _save() {
    try { localStorage.setItem(this.storageKey, JSON.stringify(this._data)); } catch {}
  }

  /** lessonKey = "{chapterId}_{videoId}" */
  markCompleted(lessonKey, jobId) {
    this._data.lessons[lessonKey] = {
      state: "completed",
      job_id: jobId,
      completedAt: new Date().toISOString(),
    };
    this._save();
  }

  getJobId(lessonKey) {
    return this._data.lessons[lessonKey]?.job_id ?? null;
  }

  isCompleted(lessonKey) {
    return this._data.lessons[lessonKey]?.state === "completed";
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmtDuration(ms) {
  if (!ms) return "";
  const total = Math.floor(parseInt(ms, 10) / 1000);
  if (isNaN(total) || total <= 0) return "";
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function lessonKey(chapterId, videoId) {
  return `${chapterId}_${videoId}`;
}

function computeProgressRatio(lessons) {
  if (!lessons.length) return 0;
  const done = lessons.filter((l) => l.state === "completed").length;
  return done / lessons.length;
}

// ─── CourseStudyComponent ──────────────────────────────────────────────────────

class CourseStudyComponent {
  constructor() {
    // Cache DOM Elements
    this.layout = document.getElementById("courseStudyLayout");
    this.courseNameText = document.getElementById("studyCourseName");
    this.exitBtn = document.getElementById("exitCourseModeBtn");
    this.refreshBtn = document.getElementById("refreshCourseModeBtn");
    this.lessonList = document.getElementById("studyLessonList");
    
    this.welcomeView = document.getElementById("studyWelcomeView");
    this.progressView = document.getElementById("studyProgressView");
    this.playerView = document.getElementById("studyPlayerView");
    
    this.progressFill = document.getElementById("studyProgressFill");
    this.progressPercent = document.getElementById("studyProgressPercent");
    this.progressMessage = document.getElementById("studyProgressMessage");
    this.progressSteps = document.getElementById("studyProgressSteps");
    
    this.playerTitle = document.getElementById("studyPlayerTitle");
    this.videoContainer = document.getElementById("studyVideoContainer");
    this.audioContainer = document.getElementById("studyAudioContainer");
    this.videoPlayer = document.getElementById("studyResultVideo");
    this.audioPlayer = document.getElementById("studyResultAudio");
    this.downloadBtn = document.getElementById("studyDownloadBtn");
    this.learnBtn = document.getElementById("studyLearnBtn");
    this.learningContent = document.getElementById("studyLearningContent");

    // Quiz elements
    this.quizContainer = document.querySelector(".quiz-container");
    this.quizLoading = document.querySelector(".quiz-loading");
    this.quizStartScreen = document.querySelector(".quiz-start-screen");
    this.quizActiveScreen = document.querySelector(".quiz-active-screen");
    this.quizResultScreen = document.querySelector(".quiz-result-screen");
    this.startQuizBtn = document.getElementById("startQuizBtn");
    this.quizQuestionNum = document.getElementById("quizQuestionNum");
    this.quizTimer = document.getElementById("quizTimer");
    this.quizQuestionText = document.getElementById("quizQuestionText");
    this.quizOptionsList = document.getElementById("quizOptionsList");
    this.quizExplanationBox = document.getElementById("quizExplanationBox");
    this.quizExplanationText = document.getElementById("quizExplanationText");
    this.quizNextBtn = document.getElementById("quizNextBtn");
    this.quizScoreBadge = document.getElementById("quizScoreBadge");
    this.quizScoreText = document.getElementById("quizScoreText");
    this.quizReviewList = document.getElementById("quizReviewList");
    this.restartQuizBtn = document.getElementById("restartQuizBtn");

    // Practice elements
    this.practiceContainer = document.querySelector(".practice-container");
    this.practiceLoading = document.querySelector(".practice-loading");
    this.practiceStartScreen = document.querySelector(".practice-start-screen");
    this.practiceActiveScreen = document.querySelector(".practice-active-screen");
    this.practiceResultScreen = document.querySelector(".practice-result-screen");
    this.startPracticeBtn = document.getElementById("startPracticeBtn");
    this.practiceTaskNum = document.getElementById("practiceTaskNum");
    this.practiceHintBtn = document.getElementById("practiceHintBtn");
    this.practiceTaskTitle = document.getElementById("practiceTaskTitle");
    this.practiceTaskQuestion = document.getElementById("practiceTaskQuestion");
    this.practiceHintBox = document.getElementById("practiceHintBox");
    this.practiceHintText = document.getElementById("practiceHintText");
    this.terminalInput = document.getElementById("terminalInput");
    this.practiceFeedbackBox = document.getElementById("practiceFeedbackBox");
    this.practiceFeedbackTitle = document.getElementById("practiceFeedbackTitle");
    this.practiceFeedbackText = document.getElementById("practiceFeedbackText");
    this.practiceSubmitBtn = document.getElementById("practiceSubmitBtn");
    this.practiceNextBtn = document.getElementById("practiceNextBtn");
    this.restartPracticeBtn = document.getElementById("restartPracticeBtn");

    // Lab elements
    this.labContainer = document.querySelector(".lab-container");
    this.labLoading = document.querySelector(".lab-loading");
    this.labStartScreen = document.querySelector(".lab-start-screen");
    this.labActiveScreen = document.querySelector(".lab-active-screen");
    this.labResultScreen = document.querySelector(".lab-result-screen");
    this.generateLabBtn = document.getElementById("generateLabBtn");
    this.labTitle = document.getElementById("labTitle");
    this.labScenario = document.getElementById("labScenario");
    this.labRoadmap = document.getElementById("labRoadmap");
    this.labStepTitle = document.getElementById("labStepTitle");
    this.labHintBtn = document.getElementById("labHintBtn");
    this.labStepInstruction = document.getElementById("labStepInstruction");
    this.labHintBox = document.getElementById("labHintBox");
    this.labHintText = document.getElementById("labHintText");
    this.labTerminalInput = document.getElementById("labTerminalInput");
    this.labFeedbackBox = document.getElementById("labFeedbackBox");
    this.labFeedbackTitle = document.getElementById("labFeedbackTitle");
    this.labFeedbackText = document.getElementById("labFeedbackText");
    this.labSubmitBtn = document.getElementById("labSubmitBtn");
    this.labNextBtn = document.getElementById("labNextBtn");
    this.restartLabBtn = document.getElementById("restartLabBtn");

    // Lab enhanced elements
    this.labUnlockBanner = document.getElementById("labUnlockBanner");
    this.labForceUnlockBtn = document.getElementById("labForceUnlockBtn");
    this.labChapterSelector = document.getElementById("labChapterSelector");
    this.labChapterList = document.getElementById("labChapterList");
    this.labSelectAllChapters = document.getElementById("labSelectAllChapters");
    this.labLearningObjective = document.getElementById("labLearningObjective");
    this.labLearningObjectiveText = document.getElementById("labLearningObjectiveText");
    this.labAttemptBadge = document.getElementById("labAttemptBadge");
    this.labHintLevel = document.getElementById("labHintLevel");
    this.labMentorTipBox = document.getElementById("labMentorTipBox");
    this.labMentorTipText = document.getElementById("labMentorTipText");
    this.labSummaryTable = document.getElementById("labSummaryTable");

    // Initialize State
    this.folderId = null;
    this.folderName = "";
    this.chapters = [];
    this.totalChapters = 0;
    this.nextOffset = 0;
    this.hasMore = false;
    this.activeLesson = null; // { chapterId, lesson }
    this.progress = null; // ProgressTracker instance
    
    this.activeEventSource = null;
    this.activePollingInterval = null;
    this.isLoadingMore = false;

    // Track currently playing lesson for voice change
    this.playingJobId = null;
    this.playingVideoName = null;

    // Track active job IDs for quiz/practice loaded
    this.currentQuizJobId = null;
    this.currentPracticeJobId = null;

    // Difficulty selection state
    this.selectedQuizDifficulty = "medium";
    this.selectedPracticeDifficulty = "medium";

    // Lab state
    this.labUnlocked = false;
    this.labSelectedJobIds = [];
    this.labStepAttempts = {};  // { stepIdx: attemptCount }
    this.labStepHints = {};     // { stepIdx: hintCount }

    this.initEvents();
    this.initResizer();
  }

  initEvents() {
    if (this.exitBtn) {
      this.exitBtn.addEventListener("click", () => this.exit());
    }
    if (this.refreshBtn) {
      this.refreshBtn.addEventListener("click", () => this.refreshCourse());
    }
    if (this.videoPlayer) {
      this.videoPlayer.addEventListener("ended", () => this.playNextLesson());
    }
    if (this.audioPlayer) {
      this.audioPlayer.addEventListener("ended", () => this.playNextLesson());
    }
    window.addEventListener("vidlearn:enterCourseMode", (e) => {
      this.enter(e.detail);
    });

    // Workspace Focus Layout Toggle button
    const toggleLayoutBtn = document.getElementById("toggleWorkspaceLayoutBtn");
    if (toggleLayoutBtn) {
      toggleLayoutBtn.addEventListener("click", () => {
        const grid = document.querySelector(".study-player-grid");
        if (grid) {
          const isFocus = grid.classList.toggle("workspace-focus-mode");
          toggleLayoutBtn.innerHTML = isFocus
            ? '<i class="fas fa-compress-alt"></i> Xem Video'
            : '<i class="fas fa-expand-alt"></i> Phóng to';
          
          // Trigger window resize event to let player components resize if needed
          window.dispatchEvent(new Event('resize'));
        }
      });
    }

    // Cancel study job button
    const cancelStudyBtn = document.getElementById("cancelStudyJobBtn");
    if (cancelStudyBtn) {
      cancelStudyBtn.addEventListener("click", async () => {
        if (!this.currentJobId) return;
        if (confirm("Bạn có chắc chắn muốn hủy tiến trình lồng tiếng cho bài học này?")) {
          try {
            cancelStudyBtn.disabled = true;
            cancelStudyBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang hủy...';
            
            // Call cancel API
            await apiService.request(`/api/cancel/${this.currentJobId}`, {
              method: "POST"
            });
            
            showToast("Đã hủy tiến trình lồng tiếng", "info");
            
            this.cleanupJobTracking();
            
            if (this.progressView) this.progressView.style.display = "none";
            if (this.welcomeView) this.welcomeView.style.display = "block";
            
            cancelStudyBtn.disabled = false;
            cancelStudyBtn.innerHTML = '<i class="fas fa-ban" style="margin-right: 6px;"></i> Hủy tiến trình lồng tiếng';
          } catch (e) {
            console.error("Failed to cancel study job:", e);
            showToast("Lỗi khi hủy tiến trình", "error");
            cancelStudyBtn.disabled = false;
            cancelStudyBtn.innerHTML = '<i class="fas fa-ban" style="margin-right: 6px;"></i> Hủy tiến trình lồng tiếng';
          }
        }
      });
    }

    // Change voice button in player view
    const studyChangeVoiceBtn = document.getElementById("studyChangeVoiceBtn");
    if (studyChangeVoiceBtn) {
      studyChangeVoiceBtn.addEventListener("click", () => {
        if (!this.playingJobId) {
          showToast("Không có bài học nào đang phát để đổi giọng đọc", "warning");
          return;
        }
        this.studyChangeVoice(this.playingJobId, this.playingVideoName || "Bài học");
      });
    }

    window.addEventListener("vidlearn:courseJobCompleted", (e) => {
      const { chapterId, videoId, jobId } = e.detail;
      if (this.progress && this.folderId) {
        const key = lessonKey(chapterId, videoId);
        this.progress.markCompleted(key, jobId);
        this.renderLessonTree();
        this.updateSidebarSummary();
      }
    });

    this.initTabEvents();
  }

  initResizer() {
    const resizer = document.getElementById("sidebarResizer");
    const layout = this.layout;
    if (!resizer || !layout) return;

    // Restore saved width from localStorage if present
    const savedWidth = localStorage.getItem("vidlearn_course_sidebar_width");
    if (savedWidth) {
      if (window.innerWidth > 1024) {
        layout.style.gridTemplateColumns = `${savedWidth}px auto 1fr`;
      }
    }

    let isDragging = false;

    resizer.addEventListener("mousedown", (e) => {
      e.preventDefault();
      isDragging = true;
      resizer.classList.add("is-dragging");
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    });

    document.addEventListener("mousemove", (e) => {
      if (!isDragging) return;
      const rect = layout.getBoundingClientRect();
      const newWidth = e.clientX - rect.left;
      
      const minWidth = 240;
      const maxWidth = 600;
      
      const clampedWidth = Math.max(minWidth, Math.min(maxWidth, newWidth));
      layout.style.gridTemplateColumns = `${clampedWidth}px auto 1fr`;
      localStorage.setItem("vidlearn_course_sidebar_width", clampedWidth);
    });

    document.addEventListener("mouseup", () => {
      if (isDragging) {
        isDragging = false;
        resizer.classList.remove("is-dragging");
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        window.dispatchEvent(new Event("resize"));
      }
    });

    // Touch events support
    resizer.addEventListener("touchstart", (e) => {
      e.preventDefault();
      isDragging = true;
      resizer.classList.add("is-dragging");
      document.body.style.userSelect = "none";
    });

    document.addEventListener("touchmove", (e) => {
      if (!isDragging) return;
      if (e.touches.length === 0) return;
      const clientX = e.touches[0].clientX;
      const rect = layout.getBoundingClientRect();
      const newWidth = clientX - rect.left;
      const minWidth = 240;
      const maxWidth = 600;
      
      const clampedWidth = Math.max(minWidth, Math.min(maxWidth, newWidth));
      layout.style.gridTemplateColumns = `${clampedWidth}px auto 1fr`;
      localStorage.setItem("vidlearn_course_sidebar_width", clampedWidth);
    });

    document.addEventListener("touchend", () => {
      if (isDragging) {
        isDragging = false;
        resizer.classList.remove("is-dragging");
        document.body.style.userSelect = "";
        window.dispatchEvent(new Event("resize"));
      }
    });
  }

  enter(detail) {
    const { folderId, folderName } = detail;
    if (this.folderId === folderId && this.layout && this.layout.style.display === "grid") {
      console.log("Already in Course Study Mode for folder:", folderId);
      return;
    }
    this.folderId = folderId;
    this.folderName = folderName || "Khóa Học";
    this.chapters = [];
    this.totalChapters = 0;
    this.nextOffset = 0;
    this.hasMore = false;
    this.activeLesson = null;
    this.progress = new ProgressTracker(folderId);

    localStorage.setItem("vidlearn_course_mode", "true");
    localStorage.setItem("vidlearn_course_folder_id", folderId);
    localStorage.setItem("vidlearn_course_folder_name", this.folderName);
    this.isRestored = false;

    // Stop and clean up any existing media/listeners
    this.stopMedia();
    this.cleanupJobTracking();

    // Toggle main views
    const mainLayout = document.querySelector(".main-layout");
    if (mainLayout) mainLayout.style.display = "none";
    if (this.layout) this.layout.style.display = "grid";
    if (this.courseNameText) this.courseNameText.textContent = this.folderName;

    // Show welcome panel
    this.showView("welcome");

    // Load first chapter page
    this.loadFirstChapter();
  }

  exit() {
    this.stopMedia();
    this.cleanupJobTracking();

    // Reset Workspace Focus mode on exit
    const grid = document.querySelector(".study-player-grid");
    if (grid) grid.classList.remove("workspace-focus-mode");
    const toggleLayoutBtn = document.getElementById("toggleWorkspaceLayoutBtn");
    if (toggleLayoutBtn) {
      toggleLayoutBtn.innerHTML = '<i class="fas fa-expand-alt"></i> Phóng to';
    }

    localStorage.removeItem("vidlearn_course_mode");
    localStorage.removeItem("vidlearn_course_folder_id");
    localStorage.removeItem("vidlearn_course_folder_name");
    localStorage.removeItem("vidlearn_course_active_lesson_chapter_id");
    localStorage.removeItem("vidlearn_course_active_lesson_video_id");
    localStorage.removeItem("vidlearn_course_chapters");
    localStorage.removeItem("vidlearn_course_next_offset");
    localStorage.removeItem("vidlearn_course_has_more");
    localStorage.removeItem("vidlearn_course_total_chapters");
    localStorage.removeItem("vidlearn_course_cache_folder_id");

    if (this.layout) this.layout.style.display = "none";
    const mainLayout = document.querySelector(".main-layout");
    if (mainLayout) mainLayout.style.display = "grid";

    this.folderId = null;
    this.chapters = [];
    this.activeLesson = null;

    // Dispatch event to trigger explorer sidebar update or other components sync
    window.dispatchEvent(new CustomEvent("vidlearn:exitCourseMode"));
  }

  showView(viewName) {
    if (this.welcomeView) this.welcomeView.style.display = viewName === "welcome" ? "block" : "none";
    if (this.progressView) this.progressView.style.display = viewName === "progress" ? "block" : "none";
    if (this.playerView) this.playerView.style.display = viewName === "player" ? "block" : "none";

    const errorAlert = document.getElementById("studyErrorAlert");
    if (errorAlert) errorAlert.remove();
  }

  stopMedia() {
    if (this.videoPlayer) {
      this.videoPlayer.pause();
      this.videoPlayer.src = "";
      this.videoPlayer.load();
    }
    if (this.audioPlayer) {
      this.audioPlayer.pause();
      this.audioPlayer.src = "";
      this.audioPlayer.load();
    }
  }

  cleanupJobTracking() {
    this.currentJobId = null;
    if (this.activeEventSource) {
      this.activeEventSource.close();
      this.activeEventSource = null;
    }
    if (this.activePollingInterval) {
      clearInterval(this.activePollingInterval);
      this.activePollingInterval = null;
    }
  }

  saveChaptersToCache() {
    localStorage.setItem("vidlearn_course_cache_folder_id", this.folderId);
    localStorage.setItem("vidlearn_course_chapters", JSON.stringify(this.chapters));
    localStorage.setItem("vidlearn_course_next_offset", this.nextOffset);
    localStorage.setItem("vidlearn_course_has_more", this.hasMore ? "true" : "false");
    localStorage.setItem("vidlearn_course_total_chapters", this.totalChapters);
    localStorage.setItem(`vidlearn_course_loaded_count_${this.folderId}`, this.chapters.length);
  }

  loadChaptersFromCache() {
    const cacheFolderId = localStorage.getItem("vidlearn_course_cache_folder_id");
    if (cacheFolderId !== this.folderId) return false;

    const cached = localStorage.getItem("vidlearn_course_chapters");
    if (!cached) return false;
    try {
      this.chapters = JSON.parse(cached);
      this.nextOffset = parseInt(localStorage.getItem("vidlearn_course_next_offset"), 10) || 0;
      this.hasMore = localStorage.getItem("vidlearn_course_has_more") === "true";
      this.totalChapters = parseInt(localStorage.getItem("vidlearn_course_total_chapters"), 10) || 0;
      return true;
    } catch (e) {
      console.warn("Failed to parse cached chapters:", e);
      return false;
    }
  }

  restoreActiveLesson() {
    if (!this.isRestored) {
      this.isRestored = true;
      const savedChId = localStorage.getItem("vidlearn_course_active_lesson_chapter_id");
      const savedVidId = localStorage.getItem("vidlearn_course_active_lesson_video_id");
      if (savedChId && savedVidId) {
        let foundLesson = null;
        for (const ch of this.chapters) {
          if (ch.chapter_id === savedChId) {
            const ls = ch.lessons.find((l) => l.video_id === savedVidId);
            if (ls) {
              foundLesson = ls;
              break;
            }
          }
        }
        if (foundLesson) {
          this.activeLesson = { chapterId: savedChId, lesson: foundLesson };
          
          // Highlight in sidebar
          const items = this.lessonList.querySelectorAll(".lesson-item");
          items.forEach((item) => {
            const itemVideoId = item.getAttribute("data-video-id");
            const itemChapterId = item.getAttribute("data-chapter-id");
            if (itemVideoId === savedVidId && itemChapterId === savedChId) {
              item.classList.add("active");
            } else {
              item.classList.remove("active");
            }
          });

          // Play if completed, do not auto-start process if not completed (to avoid prompt loops)
          const key = lessonKey(savedChId, savedVidId);
          if (this.progress.isCompleted(key)) {
            const jobId = this.progress.getJobId(key);
            this.playLesson(jobId, foundLesson.video_name);
          }
        }
      }
    }
  }

  async refreshCourse() {
    const btn = document.getElementById("refreshCourseModeBtn");
    const icon = btn?.querySelector(".fa-sync-alt");
    if (icon) icon.classList.add("fa-spin");
    if (btn) btn.disabled = true;

    try {
      localStorage.removeItem("vidlearn_course_chapters");
      localStorage.removeItem("vidlearn_course_next_offset");
      localStorage.removeItem("vidlearn_course_has_more");
      localStorage.removeItem("vidlearn_course_total_chapters");
      localStorage.removeItem(`vidlearn_course_loaded_count_${this.folderId}`);
      this.chapters = [];
      this.nextOffset = 0;
      this.hasMore = false;
      this.totalChapters = 0;
      this.isRestored = false;
      await this.loadFirstChapter();
      showToast("Đồng bộ danh sách thành công!", "success");
    } catch (err) {
      showToast("Lỗi đồng bộ: " + err.message, "error");
    } finally {
      if (icon) icon.classList.remove("fa-spin");
      if (btn) btn.disabled = false;
    }
  }

  async loadFirstChapter() {
    if (this.loadChaptersFromCache()) {
      this.renderLessonTree();
      this.restoreActiveLesson();
      return;
    }

    if (this.lessonList) {
      this.lessonList.innerHTML = `
        <div class="explorer-loading">
          <i class="fas fa-spinner fa-spin"></i> Đang tải cấu trúc khóa học...
        </div>
      `;
    }

    try {
      const savedCount = parseInt(localStorage.getItem(`vidlearn_course_loaded_count_${this.folderId}`), 10) || 1;
      await this.loadChaptersUpTo(savedCount);
    } catch (error) {
      console.error("Failed to load course tree:", error);
      showToast("Không thể tải khóa học: " + error.message, "error");
      this.exit();
    }
  }

  async loadChaptersUpTo(targetCount) {
    let currentCount = 0;
    this.chapters = [];
    this.nextOffset = 0;
    this.hasMore = true;

    while (currentCount < targetCount && this.hasMore) {
      const batchLimit = Math.min(10, targetCount - currentCount);
      const response = await apiService.scanCourse(this.folderId, this.nextOffset, batchLimit);
      
      this.chapters = [...this.chapters, ...response.chapters];
      this.nextOffset = response.next_offset;
      this.hasMore = response.has_more;
      this.totalChapters = response.total_chapters;
      
      currentCount = this.chapters.length;
      if (response.chapters.length === 0) break;
    }

    this.saveChaptersToCache();
    this.renderLessonTree();
    this.restoreActiveLesson();
  }

  async loadMoreChapters(playFirstOfNew = false) {
    if (this.isLoadingMore || !this.hasMore) return;
    this.isLoadingMore = true;

    const moreBtn = document.getElementById("studyLoadMoreChaptersBtn");
    if (moreBtn && !playFirstOfNew) {
      moreBtn.disabled = true;
      moreBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang tải...';
    }

    try {
      const response = await apiService.scanCourse(this.folderId, this.nextOffset, 1);
      const newChapters = response.chapters;
      
      this.chapters = [...this.chapters, ...newChapters];
      this.nextOffset = response.next_offset;
      this.hasMore = response.has_more;

      this.saveChaptersToCache();
      this.renderLessonTree();

      if (playFirstOfNew && newChapters.length > 0 && newChapters[0].lessons.length > 0) {
        const nextCh = newChapters[0];
        const nextLs = nextCh.lessons[0];
        this.selectLesson(nextCh.chapter_id, nextLs);
      }
    } catch (error) {
      console.error("Failed to load more chapters:", error);
      showToast("Không thể tải thêm chương: " + error.message, "error");
    } finally {
      this.isLoadingMore = false;
    }
  }

  renderLessonTree() {
    if (!this.lessonList) return;
    this.lessonList.innerHTML = "";

    // Insert dynamic Sidebar summary if not present
    let summaryEl = this.layout.querySelector(".sidebar-summary-container");
    if (!summaryEl) {
      summaryEl = document.createElement("div");
      summaryEl.className = "sidebar-summary-container";
      summaryEl.style.cssText = "padding: 0.5rem 0 0.85rem 0; border-bottom: 1px solid var(--border-glass); margin-bottom: 0.85rem;";
      summaryEl.innerHTML = `
        <div style="display: flex; justify-content: space-between; font-size: 0.82rem; color: var(--text-secondary); margin-bottom: 6px;">
          <span id="studySummaryCount">0/0 bài | 0 chương đã tải</span>
          <span id="studyTotalChaptersCount">/ 0 chương</span>
        </div>
        <div class="progress-bar" style="height: 6px; margin-bottom: 0; background: rgba(255,255,255,0.06); border-radius: 999px; overflow: hidden;">
          <div class="progress-fill" id="studySidebarProgressFill" style="width: 0%; height: 100%; background: var(--accent-emerald); transition: width 0.3s ease;"></div>
        </div>
      `;
      // Insert before lesson list
      const sidebar = this.layout.querySelector(".course-study-sidebar");
      if (sidebar) {
        sidebar.insertBefore(summaryEl, this.lessonList);
      }
    }

    // Render Chapters
    this.chapters.forEach((chapter) => {
      const folderNode = document.createElement("div");
      folderNode.className = "folder-node";
      folderNode.setAttribute("data-chapter-id", chapter.chapter_id);

      const folderTitle = document.createElement("div");
      folderTitle.className = "folder-node-title";
      folderTitle.innerHTML = `
        <i class="fas fa-folder-open folder-icon"></i>
        <span class="folder-name-text" title="${chapter.chapter_name}">${chapter.chapter_name}</span>
        <i class="fas fa-chevron-down fold-arrow"></i>
      `;

      const lessonsContainer = document.createElement("div");
      lessonsContainer.className = "folder-node-lessons";
      lessonsContainer.style.display = "flex";

      folderTitle.addEventListener("click", () => {
        const isCollapsed = lessonsContainer.style.display === "none";
        lessonsContainer.style.display = isCollapsed ? "flex" : "none";
        folderTitle.querySelector(".fold-arrow").style.transform = isCollapsed ? "rotate(0deg)" : "rotate(-90deg)";
        folderTitle.querySelector(".folder-icon").className = isCollapsed ? "fas fa-folder-open folder-icon" : "fas fa-folder folder-icon";
      });

      chapter.lessons.forEach((lesson) => {
        const item = this.createLessonItemElement(chapter.chapter_id, lesson);
        lessonsContainer.appendChild(item);
      });

      folderNode.appendChild(folderTitle);
      folderNode.appendChild(lessonsContainer);
      this.lessonList.appendChild(folderNode);
    });

    // Update Sidebar Progress & Summary
    this.updateSidebarSummary();

    // Render Load More Chapters Button at bottom
    if (this.hasMore) {
      const loadMoreContainer = document.createElement("div");
      loadMoreContainer.style.padding = "8px 0";
      loadMoreContainer.innerHTML = `
        <button id="studyLoadMoreChaptersBtn" class="btn-outline" style="width: 100%; padding: 8px; font-size: 0.85rem; border-radius: 8px;">
          <i class="fas fa-plus"></i> Tải thêm chương
        </button>
      `;
      loadMoreContainer.querySelector("button").addEventListener("click", () => this.loadMoreChapters(false));
      this.lessonList.appendChild(loadMoreContainer);
    }
  }

  createLessonItemElement(chapterId, lesson) {
    const key = lessonKey(chapterId, lesson.video_id);
    const isDone = this.progress.isCompleted(key);
    
    let statusText = "Chưa học";
    let iconClass = "fa-circle-play";
    let statusClass = "";

    if (isDone) {
      statusText = "Đã dịch";
      iconClass = "fa-circle-check";
      statusClass = "completed";
    }

    // Check if it matches currently active lesson
    const isActive = this.activeLesson && this.activeLesson.lesson.video_id === lesson.video_id && this.activeLesson.chapterId === chapterId;
    const activeClass = isActive ? "active" : "";

    const item = document.createElement("div");
    item.className = `lesson-item ${activeClass} ${statusClass}`;
    item.setAttribute("data-video-id", lesson.video_id);
    item.setAttribute("data-chapter-id", chapterId);

    const durationText = lesson.duration_ms ? fmtDuration(lesson.duration_ms) : "";
    const durationSpan = durationText ? `
      <span class="lesson-item-duration" title="Thời lượng video">
        <i class="far fa-clock"></i> ${durationText}
      </span>
    ` : "";

    // Subtitle badges
    let srtBadgeHtml = "";
    if (lesson.srt_name) {
      const nameLower = lesson.srt_name.toLowerCase();
      let label = "CC";
      let badgeClass = "badge-srt-generic";
      
      if (nameLower.includes("_vi") || nameLower.includes("_vn") || nameLower.includes("vi.srt") || nameLower.includes("vn.srt")) {
        label = "VI";
        badgeClass = "badge-srt-vi";
      } else if (nameLower.includes("_en") || nameLower.includes("en.srt")) {
        label = "EN";
        badgeClass = "badge-srt-en";
      }
      srtBadgeHtml = `<span class="srt-badge ${badgeClass}" title="Phụ đề: ${lesson.srt_name}">${label}</span>`;
    }

    const cleanName = lesson.video_name.substring(0, lesson.video_name.lastIndexOf(".")) || lesson.video_name;

    const addToQueueBtnHtml = (!isDone && lesson.srt_id) ? `
      <button class="study-add-to-queue-btn" title="Thêm vào hàng đợi" style="background: none; border: none; color: var(--text-muted); cursor: pointer; padding: 2px 4px; display: inline-flex; align-items: center; justify-content: center; font-size: 0.8rem; transition: var(--transition); border-radius: 4px;">
        <i class="fas fa-plus-circle" style="color: var(--accent-light); opacity: 0.7; transition: var(--transition);"></i>
      </button>
    ` : "";

    item.innerHTML = `
      <i class="fas ${iconClass} lesson-item-icon"></i>
      <div class="lesson-item-details" style="flex: 1; display: flex; flex-direction: column;">
        <span class="lesson-item-title" title="${lesson.video_name}">${cleanName}</span>
        <div style="display: flex; align-items: center; justify-content: space-between; margin-top: 4px;">
          <span class="lesson-item-status">${statusText}</span>
          <div style="display: flex; align-items: center; gap: 6px;">
            ${addToQueueBtnHtml}
            <div class="srt-badges-container" style="display: inline-flex; gap: 3px;">
              ${srtBadgeHtml}
            </div>
            ${durationSpan}
          </div>
        </div>
      </div>
    `;

    const qBtn = item.querySelector(".study-add-to-queue-btn");
    if (qBtn) {
      qBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        this.addLessonToQueue(chapterId, lesson);
      });
      qBtn.addEventListener("mouseenter", () => {
        const i = qBtn.querySelector("i");
        if (i) {
          i.style.opacity = "1";
          i.style.transform = "scale(1.15)";
        }
      });
      qBtn.addEventListener("mouseleave", () => {
        const i = qBtn.querySelector("i");
        if (i) {
          i.style.opacity = "0.7";
          i.style.transform = "scale(1)";
        }
      });
    }

    item.addEventListener("click", () => this.selectLesson(chapterId, lesson));
    return item;
  }

  addLessonToQueue(chapterId, lesson) {
    const ttsEngineSelect = document.getElementById("globalTtsEngineSelect");
    const ttsEngine = ttsEngineSelect ? ttsEngineSelect.value : "edge";
    const ttsVoiceSelect = document.getElementById("globalTtsVoiceSelect");
    const ttsVoice = ttsVoiceSelect ? ttsVoiceSelect.value : null;

    const cleanName = lesson.video_name.substring(0, lesson.video_name.lastIndexOf(".")) || lesson.video_name;
    
    queueService.addToQueue({
      name: cleanName,
      type: "course",
      chapterId: chapterId,
      videoId: lesson.video_id,
      srtId: lesson.srt_id,
      audioOnly: false,
      ttsEngine: ttsEngine,
      ttsVoice: ttsVoice
    });

    showToast(`Đã thêm "${cleanName}" vào hàng đợi!`, "success");
  }

  updateSidebarSummary() {
    let totalLoaded = 0;
    let completedCount = 0;

    this.chapters.forEach((chapter) => {
      totalLoaded += chapter.lessons.length;
      chapter.lessons.forEach((lesson) => {
        const key = lessonKey(chapter.chapter_id, lesson.video_id);
        if (this.progress.isCompleted(key)) {
          completedCount++;
        }
      });
    });

    const summaryText = document.getElementById("studySummaryCount");
    const chaptersText = document.getElementById("studyTotalChaptersCount");
    const progressFill = document.getElementById("studySidebarProgressFill");

    if (summaryText) {
      summaryText.textContent = `${completedCount}/${totalLoaded} bài | ${this.chapters.length} chương đã tải`;
    }
    if (chaptersText) {
      chaptersText.textContent = `/ ${this.totalChapters} chương`;
    }
    if (progressFill) {
      const ratio = totalLoaded > 0 ? completedCount / totalLoaded : 0;
      progressFill.style.width = `${ratio * 100}%`;
    }
  }

  selectLesson(chapterId, lesson) {
    // Highlight sidebar
    const items = this.lessonList.querySelectorAll(".lesson-item");
    items.forEach((item) => {
      const itemVideoId = item.getAttribute("data-video-id");
      const itemChapterId = item.getAttribute("data-chapter-id");
      if (itemVideoId === lesson.video_id && itemChapterId === chapterId) {
        item.classList.add("active");
      } else {
        item.classList.remove("active");
      }
    });

    this.activeLesson = { chapterId, lesson };
    const key = lessonKey(chapterId, lesson.video_id);

    localStorage.setItem("vidlearn_course_active_lesson_chapter_id", chapterId);
    localStorage.setItem("vidlearn_course_active_lesson_video_id", lesson.video_id);

    this.currentQuizJobId = null;
    this.currentPracticeJobId = null;
    this.switchTab("notes");

    if (this.progress.isCompleted(key)) {
      const jobId = this.progress.getJobId(key);
      this.playLesson(jobId, lesson.video_name);
    } else {
      if (!lesson.srt_id) {
        showToast(`Không tìm thấy phụ đề khớp cho "${lesson.video_name}"`, "error");
        // Mark item as error in sidebar UI
        const item = this.lessonList.querySelector(`.lesson-item[data-video-id="${lesson.video_id}"][data-chapter-id="${chapterId}"]`);
        if (item) {
          item.className = "lesson-item active error";
          item.querySelector(".lesson-item-status").textContent = "Không có phụ đề";
          item.querySelector(".lesson-item-icon").className = "fas fa-circle-exclamation lesson-item-icon";
        }
        return;
      }

      this.promptTtsEngine(lesson.video_name).then((res) => {
        if (res && res.engine) {
          this.processLesson(chapterId, lesson, res.engine, res.voice);
        }
      });
    }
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

      // Live summary update function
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

      // Populate initially based on checked radio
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

  async processLesson(chapterId, lesson, ttsEngine = "edge", ttsVoice = null) {
    this.stopMedia();
    this.cleanupJobTracking();

    this.showView("progress");

    if (this.progressFill) this.progressFill.style.width = "0%";
    if (this.progressPercent) this.progressPercent.textContent = "0%";
    if (this.progressMessage) this.progressMessage.textContent = "Đang gửi yêu cầu xử lý lên Google Drive...";

    const steps = this.progressSteps ? this.progressSteps.querySelectorAll(".step") : [];
    steps.forEach((step) => {
      step.className = "step";
      step.style.opacity = "0.4";
    });

    // Mark lesson item as processing in Sidebar UI
    const item = this.lessonList.querySelector(`.lesson-item[data-video-id="${lesson.video_id}"][data-chapter-id="${chapterId}"]`);
    if (item) {
      item.className = "lesson-item active processing";
      item.querySelector(".lesson-item-status").textContent = "Đang lồng tiếng...";
      item.querySelector(".lesson-item-icon").className = "fas fa-spinner fa-spin lesson-item-icon";
    }

    const cancelStudyBtn = document.getElementById("cancelStudyJobBtn");
    if (cancelStudyBtn) {
      cancelStudyBtn.disabled = true;
      cancelStudyBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang khởi tạo...';
    }

    try {
      const data = await apiService.processDriveFiles(
        lesson.video_id,
        lesson.srt_id,
        "explorer",
        false,
        ttsEngine,
        ttsVoice
      );
      this.trackJobProgress(data.job_id, chapterId, lesson);
    } catch (error) {
      console.error("Failed to start processing lesson:", error);
      this.showStudyError(error.message, chapterId, lesson);
    }
  }

  trackJobProgress(jobId, chapterId, lesson) {
    this.cleanupJobTracking();
    this.currentJobId = jobId;

    const cancelStudyBtn = document.getElementById("cancelStudyJobBtn");
    if (cancelStudyBtn) {
      cancelStudyBtn.disabled = false;
      cancelStudyBtn.innerHTML = '<i class="fas fa-ban" style="margin-right: 6px;"></i> Hủy tiến trình lồng tiếng';
    }

    let sseConnected = false;
    const sseTimeout = setTimeout(() => {
      if (!sseConnected) {
        console.warn("SSE connection timed out after 3s. Falling back to polling...");
        if (this.activeEventSource) {
          this.activeEventSource.close();
          this.activeEventSource = null;
        }
        startPolling();
      }
    }, 3000);

    const handleProgress = (data) => {
      const percent = data.progress !== undefined ? data.progress : (data.percent || 0);
      const message = data.message || "Đang xử lý...";
      const status = data.status || "processing";

      if (this.progressFill) this.progressFill.style.width = `${percent}%`;
      if (this.progressPercent) this.progressPercent.textContent = `${percent}%`;
      if (this.progressMessage) this.progressMessage.textContent = message;

      this.updateProgressSteps(percent, status);

      if (status === "completed") {
        this.cleanupJobTracking();
        const key = lessonKey(chapterId, lesson.video_id);
        this.progress.markCompleted(key, jobId);

        // Update item in sidebar
        const item = this.lessonList.querySelector(`.lesson-item[data-video-id="${lesson.video_id}"][data-chapter-id="${chapterId}"]`);
        if (item) {
          item.className = "lesson-item active completed";
          item.querySelector(".lesson-item-status").textContent = "Đã dịch";
          item.querySelector(".lesson-item-icon").className = "fas fa-circle-check lesson-item-icon";
        }

        this.updateSidebarSummary();
        this.playLesson(jobId, lesson.video_name);
      } else if (status === "error") {
        this.cleanupJobTracking();
        this.showStudyError(message, chapterId, lesson);
      }
    };

    const startPolling = () => {
      if (this.activePollingInterval) return;

      const poll = async () => {
        try {
          const statusData = await apiService.getStatus(jobId);
          handleProgress(statusData);
        } catch (error) {
          console.error("Polling error:", error);
        }
      };

      poll();
      this.activePollingInterval = setInterval(poll, 2000);
    };

    // SSE Subscribe
    try {
      this.activeEventSource = apiService.subscribeToProgress(jobId);
      
      this.activeEventSource.onopen = () => {
        sseConnected = true;
        clearTimeout(sseTimeout);
        console.log("SSE connected for job:", jobId);
      };

      this.activeEventSource.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          handleProgress(data);
        } catch (err) {
          console.error("Failed to parse SSE event message data:", err);
        }
      };

      this.activeEventSource.onerror = (err) => {
        console.error("SSE connection error:", err);
        clearTimeout(sseTimeout);
        if (this.activeEventSource) {
          this.activeEventSource.close();
          this.activeEventSource = null;
        }
        startPolling();
      };
    } catch (e) {
      console.error("SSE subscription initialization failed:", e);
      clearTimeout(sseTimeout);
      startPolling();
    }
  }

  updateProgressSteps(percent, status) {
    if (!this.progressSteps) return;
    const steps = this.progressSteps.querySelectorAll(".step");
    
    steps.forEach((step) => {
      const stepName = step.dataset.step;
      let stepStatus = "pending";

      if (status === "error") {
        return;
      }
      if (status === "completed") {
        step.className = "step completed";
        step.style.opacity = "1";
        return;
      }

      // Map percent threshold to step
      if (stepName === "parse") {
        if (percent >= 10) stepStatus = "completed";
        else if (percent > 0) stepStatus = "active";
      } else if (stepName === "rewrite") {
        if (percent >= 20) stepStatus = "completed";
        else if (percent >= 10) stepStatus = "active";
      } else if (stepName === "tts") {
        if (percent >= 70) stepStatus = "completed";
        else if (percent >= 20) stepStatus = "active";
      } else if (stepName === "audio") {
        if (percent >= 95) stepStatus = "completed";
        else if (percent >= 70) stepStatus = "active";
      } else if (stepName === "merge") {
        if (percent >= 100) stepStatus = "completed";
        else if (percent >= 95) stepStatus = "active";
      }

      step.className = `step ${stepStatus}`;
      step.style.opacity = stepStatus === "pending" ? "0.4" : "1";
    });
  }

  async playLesson(jobId, videoName) {
    this.stopMedia();
    this.showView("player");

    // Track currently playing lesson for voice change
    this.playingJobId = jobId;
    this.playingVideoName = videoName;

    if (this.playerTitle) this.playerTitle.textContent = videoName;

    // Reset Learning Content
    if (this.learningContent) this.learningContent.innerHTML = "";
    
    // Bind Learning Button
    if (this.learnBtn) {
      this.learnBtn.disabled = false;
      this.learnBtn.onclick = () => this.generateAINotes(jobId, videoName);
    }

    try {
      const status = await apiService.getStatus(jobId);
      const url = `${apiService.baseUrl}/api/download/${jobId}`;

      if (status.audio_only) {
        if (this.videoContainer) this.videoContainer.style.display = "none";
        if (this.audioContainer) this.audioContainer.style.display = "block";
        if (this.playerTitle) {
          this.playerTitle.innerHTML = `<i class="fas fa-volume-up"></i> Âm thanh bài học: ${videoName}`;
        }
        if (this.downloadBtn) {
          this.downloadBtn.innerHTML = '<i class="fas fa-download"></i> Tải audio bài học';
          this.downloadBtn.onclick = () => window.open(url, "_blank");
        }
        if (this.audioPlayer) {
          this.audioPlayer.src = url;
          this.audioPlayer.play().catch((e) => console.log("Auto-play prevented:", e));
        }
      } else {
        if (this.audioContainer) this.audioContainer.style.display = "none";
        if (this.videoContainer) this.videoContainer.style.display = "block";
        if (this.playerTitle) {
          this.playerTitle.innerHTML = `<i class="fas fa-play-circle"></i> Video bài học: ${videoName}`;
        }
        if (this.downloadBtn) {
          this.downloadBtn.innerHTML = '<i class="fas fa-download"></i> Tải video bài học';
          this.downloadBtn.onclick = () => window.open(url, "_blank");
        }
        if (this.videoPlayer) {
          this.videoPlayer.src = url;
          this.videoPlayer.play().catch((e) => console.log("Auto-play prevented:", e));
        }
      }
    } catch (error) {
      console.error("Failed to load lesson media URL:", error);
      showToast("Lỗi tải bài học: " + error.message, "error");
    }
  }

  async studyChangeVoice(jobId, videoName) {
    const res = await this.promptTtsEngine(videoName);
    if (!res || !res.engine) return;

    try {
      showToast("Đang chuẩn bị chuyển đổi giọng đọc...", "info");
      this.stopMedia();
      await apiService.changeVoice(jobId, res.engine, res.voice);

      // Find the active lesson to reuse in trackJobProgress
      const lesson = this.activeLesson?.lesson;
      const chapterId = this.activeLesson?.chapterId;

      if (lesson && chapterId) {
        this.trackJobProgress(jobId, chapterId, lesson);
      } else {
        // Fallback: just show progress view and poll
        this.showView("progress");
        if (this.progressFill) this.progressFill.style.width = "0%";
        if (this.progressPercent) this.progressPercent.textContent = "0%";
        if (this.progressMessage) this.progressMessage.textContent = "Đang chuyển đổi giọng đọc...";
      }

      showToast("Đã bắt đầu chuyển đổi giọng đọc!", "success");
    } catch (error) {
      showToast("Lỗi chuyển đổi giọng đọc: " + error.message, "error");
    }
  }

  async generateAINotes(jobId, videoName) {
    if (!this.learningContent) return;
    this.learningContent.innerHTML = `
      <div class="loading">
        <i class="fas fa-spinner fa-spin"></i> Đang tạo tài liệu ôn tập bằng AI...
      </div>
    `;

    try {
      const data = await apiService.generateLearningContent(jobId);
      
      const reviewPoints = (data.review_points || []).map((p) => `<p>• ${p}</p>`).join("");
      const highlights = (data.highlights || []).map((p) => `<p>⚡ ${p}</p>`).join("");
      const itTerms = (data.it_terms || []).map((t) => `
        <div class="term-card" style="margin-bottom: 8px;">
          <strong>${t.term}</strong>
          <p style="margin: 2px 0 0 0; font-size: 0.85rem;"><b>Định nghĩa:</b> ${t.definition}</p>
          <p style="margin: 2px 0 0 0; font-size: 0.85rem; color: var(--text-muted);"><b>Ví dụ:</b> ${t.example}</p>
        </div>
      `).join("");

      const basicQ = (data.interview_questions?.basic || []).map((q) => `<li>${q}</li>`).join("");
      const interQ = (data.interview_questions?.intermediate || []).map((q) => `<li>${q}</li>`).join("");
      const advQ = (data.interview_questions?.advanced || []).map((q) => `<li>${q}</li>`).join("");

      this.learningContent.innerHTML = `
        <button id="studyDownloadNotesBtn" class="btn-outline" style="width: 100%; margin-bottom: 12px; font-size: 0.8rem; padding: 6px;">
          <i class="fas fa-download"></i> Tải tài liệu ôn tập (Markdown)
        </button>

        <div class="learning-block">
          <h4><i class="far fa-file-lines"></i> Tóm tắt bài học (Summary)</h4>
          <p style="line-height: 1.5; font-size: 0.88rem;">${data.summary || "Không có tóm tắt."}</p>
        </div>

        <div class="learning-block">
          <h4><i class="far fa-star"></i> Nội dung cần ôn tập</h4>
          ${reviewPoints || "<p>Không có dữ liệu.</p>"}
        </div>

        <div class="learning-block">
          <h4><i class="fas fa-bolt"></i> Điểm nổi bật (Highlights)</h4>
          ${highlights || "<p>Không có dữ liệu.</p>"}
        </div>

        <div class="learning-block">
          <h4><i class="fas fa-code"></i> Thuật ngữ IT cốt lõi</h4>
          ${itTerms || "<p>Không có thuật ngữ nào được tìm thấy.</p>"}
        </div>

        <div class="learning-block interview-block">
          <h4><i class="fas fa-briefcase"></i> Câu hỏi ôn tập (Self-Assessment)</h4>
          ${basicQ ? `
            <h5 style="margin: 8px 0 4px 0; font-size: 0.85rem; color: var(--accent-light);">Cơ bản</h5>
            <ul style="padding-left: 1.2rem; margin: 0;">${basicQ}</ul>
          ` : ""}
          ${interQ ? `
            <h5 style="margin: 8px 0 4px 0; font-size: 0.85rem; color: var(--accent-light);">Trung bình</h5>
            <ul style="padding-left: 1.2rem; margin: 0;">${interQ}</ul>
          ` : ""}
          ${advQ ? `
            <h5 style="margin: 8px 0 4px 0; font-size: 0.85rem; color: var(--accent-light);">Nâng cao</h5>
            <ul style="padding-left: 1.2rem; margin: 0;">${advQ}</ul>
          ` : ""}
        </div>
      `;

      // Bind download notes button
      const downloadNotesBtn = document.getElementById("studyDownloadNotesBtn");
      if (downloadNotesBtn) {
        downloadNotesBtn.addEventListener("click", () => {
          this.downloadNotesAsMarkdown(data, videoName);
        });
      }
    } catch (error) {
      console.error("Failed to generate learning content:", error);
      this.learningContent.innerHTML = `
        <p class="loading" style="color: var(--error);">
          ❌ Lỗi tạo tài liệu: ${error.message}
        </p>
      `;
    }
  }

  downloadNotesAsMarkdown(data, title) {
    let md = `# Tài liệu ôn tập: ${title}\n\n`;
    md += `## 📄 Tóm tắt bài học (Summary)\n${data.summary || "Chưa có dữ liệu."}\n\n`;
    
    md += `## 📚 Nội dung cần ôn\n`;
    if (data.review_points && data.review_points.length) {
      data.review_points.forEach((p) => { md += `- ${p}\n`; });
    } else {
      md += `Chưa có dữ liệu.\n`;
    }
    
    md += `\n## ✨ Highlight quan trọng\n`;
    if (data.highlights && data.highlights.length) {
      data.highlights.forEach((h) => { md += `- ${h}\n`; });
    } else {
      md += `Chưa có dữ liệu.\n`;
    }
    
    md += `\n## 🧩 Thuật ngữ IT quan trọng\n`;
    if (data.it_terms && data.it_terms.length) {
      data.it_terms.forEach((t) => {
        md += `### ${t.term}\n`;
        md += `- **Định nghĩa:** ${t.definition}\n`;
        md += `- **Ví dụ:** ${t.example}\n\n`;
      });
    } else {
      md += `Chưa có dữ liệu.\n`;
    }
    
    md += `\n## 💼 Câu hỏi phỏng vấn\n`;
    if (data.interview_questions) {
      const q = data.interview_questions;
      if (q.basic && q.basic.length) {
        md += `### Cơ bản\n`;
        q.basic.forEach((item) => { md += `- ${item}\n`; });
      }
      if (q.intermediate && q.intermediate.length) {
        md += `\n### Trung bình\n`;
        q.intermediate.forEach((item) => { md += `- ${item}\n`; });
      }
      if (q.advanced && q.advanced.length) {
        md += `\n### Nâng cao\n`;
        q.advanced.forEach((item) => { md += `- ${item}\n`; });
      }
    }
    
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `Learning_Notes_${title.replace(/[\s\W]+/g, "_")}.md`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  showStudyError(message, chapterId, lesson) {
    this.stopMedia();
    this.cleanupJobTracking();

    // Mark item in sidebar as error
    const item = this.lessonList.querySelector(`.lesson-item[data-video-id="${lesson.video_id}"][data-chapter-id="${chapterId}"]`);
    if (item) {
      item.className = "lesson-item active error";
      item.querySelector(".lesson-item-status").textContent = "Lỗi lồng tiếng";
      item.querySelector(".lesson-item-icon").className = "fas fa-circle-exclamation lesson-item-icon";
    }

    this.showView("welcome");

    const errorContainer = document.createElement("div");
    errorContainer.id = "studyErrorAlert";
    errorContainer.className = "card error-card animate-in";
    errorContainer.style.cssText = "text-align: center; padding: 2rem; margin-top: 1rem;";
    errorContainer.innerHTML = `
      <i class="fas fa-exclamation-triangle error-icon" style="font-size: 2.8rem; color: var(--error); display: block; margin-bottom: 1rem;"></i>
      <h3>Lỗi xử lý bài học</h3>
      <p style="font-size: 0.9rem; color: var(--text-secondary); max-width: 480px; margin: 0.5rem auto 1.5rem auto;">
        ${message}
      </p>
      <button class="btn-primary" style="padding: 6px 16px; border-radius: 8px;">Quay lại</button>
    `;
    errorContainer.querySelector("button").addEventListener("click", () => {
      errorContainer.remove();
    });

    const mainPanel = this.layout.querySelector(".course-study-main");
    if (mainPanel) {
      mainPanel.appendChild(errorContainer);
    }
  }

  playNextLesson() {
    if (!this.activeLesson) return;
    const { chapterId, lesson } = this.activeLesson;

    // Find current chapter
    const chIdx = this.chapters.findIndex((c) => c.chapter_id === chapterId);
    if (chIdx === -1) return;

    const chapter = this.chapters[chIdx];
    const lsIdx = chapter.lessons.findIndex((l) => l.video_id === lesson.video_id);
    if (lsIdx === -1) return;

    // 1. Next lesson in current chapter
    if (lsIdx + 1 < chapter.lessons.length) {
      const nextLs = chapter.lessons[lsIdx + 1];
      this.selectLesson(chapterId, nextLs);
      return;
    }

    // 2. First lesson in next loaded chapter
    if (chIdx + 1 < this.chapters.length) {
      const nextCh = this.chapters[chIdx + 1];
      if (nextCh.lessons.length > 0) {
        this.selectLesson(nextCh.chapter_id, nextCh.lessons[0]);
        return;
      }
    }

    // 3. Load next chapter from drive and play its first lesson
    if (this.hasMore) {
      showToast("Đang tải chương tiếp theo...", "success", 2000);
      this.loadMoreChapters(true); // pass playFirstOfNew = true
    } else {
      showToast("Khóa học hoàn thành! Bạn đã xem hết tất cả các bài học.", "success", 4000);
    }
  }

  // ─── Interactive Learning Workspace Tabs & Modules ──────────────────────────────────────

  initTabEvents() {
    const tabContainer = document.querySelector(".study-tabs");
    if (!tabContainer) return;

    tabContainer.addEventListener("click", (e) => {
      const tabBtn = e.target.closest(".study-tab");
      if (!tabBtn) return;

      const targetTab = tabBtn.dataset.tab;
      this.switchTab(targetTab);
    });
  }

  switchTab(tabId) {
    const tabs = document.querySelectorAll(".study-tab");
    const contents = document.querySelectorAll(".study-tab-content");

    tabs.forEach((tab) => {
      if (tab.dataset.tab === tabId) {
        tab.classList.add("active");
      } else {
        tab.classList.remove("active");
      }
    });

    contents.forEach((content) => {
      if (content.id === `tabContent${tabId.charAt(0).toUpperCase() + tabId.slice(1)}`) {
        content.style.display = "block";
      } else {
        content.style.display = "none";
      }
    });

    // Lazy load tab data if an active lesson is selected
    if (this.activeLesson) {
      const key = lessonKey(this.activeLesson.chapterId, this.activeLesson.lesson.video_id);
      const jobId = this.progress.getJobId(key);
      if (jobId) {
        if (tabId === "quiz") {
          this.initQuiz(jobId);
        } else if (tabId === "practice") {
          this.initPractice(jobId);
        } else if (tabId === "lab") {
          this.initLab();
        }
      } else {
        // Disable screens or display warning if no job ID is active
        if (tabId === "quiz") {
          this.quizStartScreen.innerHTML = `
            <h4><i class="fas fa-tasks"></i> Trắc nghiệm Lý thuyết AI</h4>
            <p style="color: var(--error);">Bài học này chưa hoàn thành. Hãy dịch lồng tiếng bài học trước khi bắt đầu làm trắc nghiệm.</p>
          `;
          this.quizStartScreen.style.display = "block";
          this.quizActiveScreen.style.display = "none";
          this.quizResultScreen.style.display = "none";
        } else if (tabId === "practice") {
          this.practiceStartScreen.innerHTML = `
            <h4><i class="fas fa-terminal"></i> Thực hành Terminal Mini</h4>
            <p style="color: var(--error);">Bài học này chưa hoàn thành. Hãy dịch lồng tiếng bài học trước khi bắt đầu thực hành.</p>
          `;
          this.practiceStartScreen.style.display = "block";
          this.practiceActiveScreen.style.display = "none";
          this.practiceResultScreen.style.display = "none";
        } else if (tabId === "lab") {
          this.initLab();
        }
      }
    }
  }

  // === QUIZ MODULE ===
  async initQuiz(jobId) {
    if (this.currentQuizJobId === jobId) return; // Already loaded
    this.currentQuizJobId = jobId;
    this.quizQuestions = [];
    this.currentQuestionIdx = 0;
    this.quizScore = 0;
    this.quizAnswers = [];
    this.selectedQuizDifficulty = "medium";

    // Show start screen with difficulty selector
    this.quizStartScreen.innerHTML = `
      <h4><i class="fas fa-tasks"></i> Trắc nghiệm Lý thuyết AI</h4>
      <p>Chọn cấp độ phù hợp và hệ thống sẽ sinh câu hỏi tương ứng.</p>
      <div class="difficulty-selector" id="quizDifficultySelector">
        <div class="difficulty-card" data-difficulty="basic">
          <i class="fas fa-seedling"></i>
          <h5>Cơ bản</h5>
          <p>Nhận biết & ghi nhớ. Đáp án rõ ràng.</p>
        </div>
        <div class="difficulty-card active" data-difficulty="medium">
          <i class="fas fa-fire"></i>
          <h5>Trung bình</h5>
          <p>Hiểu bản chất, áp dụng kiến thức.</p>
        </div>
        <div class="difficulty-card" data-difficulty="advanced">
          <i class="fas fa-bolt"></i>
          <h5>Nâng cao</h5>
          <p>Phân tích, đánh giá & so sánh giải pháp.</p>
        </div>
      </div>
      <button id="startQuizBtn" class="btn-primary" style="width: 100%; margin-top: 12px">Bắt đầu làm bài</button>
    `;
    
    this.quizContainer = document.querySelector(".quiz-container");
    this.quizLoading = document.querySelector(".quiz-loading");
    this.quizStartScreen = document.querySelector(".quiz-start-screen");
    this.quizActiveScreen = document.querySelector(".quiz-active-screen");
    this.quizResultScreen = document.querySelector(".quiz-result-screen");
    this.startQuizBtn = document.getElementById("startQuizBtn");

    // Bind difficulty selector
    const diffSelector = document.getElementById("quizDifficultySelector");
    if (diffSelector) {
      diffSelector.addEventListener("click", (e) => {
        const card = e.target.closest(".difficulty-card");
        if (!card) return;
        diffSelector.querySelectorAll(".difficulty-card").forEach(c => c.classList.remove("active"));
        card.classList.add("active");
        this.selectedQuizDifficulty = card.dataset.difficulty;
      });
    }

    this.quizStartScreen.style.display = "block";
    this.quizActiveScreen.style.display = "none";
    this.quizResultScreen.style.display = "none";
    this.quizLoading.style.display = "none";
    
    this.startQuizBtn.onclick = async () => {
      this.quizStartScreen.style.display = "none";
      this.quizLoading.style.display = "block";
      try {
        const quizData = await apiService.getLessonQuiz(jobId, this.selectedQuizDifficulty);
        this.quizQuestions = quizData;
        this.quizLoading.style.display = "none";
        this.startQuiz();
      } catch (err) {
        showToast("Không thể tải trắc nghiệm: " + err.message, "error");
        this.quizStartScreen.style.display = "block";
        this.quizLoading.style.display = "none";
      }
    };
  }

  startQuiz() {
    this.currentQuestionIdx = 0;
    this.quizScore = 0;
    this.quizAnswers = [];
    this.quizActiveScreen.style.display = "block";
    this.quizResultScreen.style.display = "none";
    this.renderQuizQuestion();
  }

  renderQuizQuestion() {
    if (this.currentQuestionIdx >= this.quizQuestions.length) {
      this.showQuizResults();
      return;
    }

    const question = this.quizQuestions[this.currentQuestionIdx];
    this.quizQuestionNum.textContent = `Câu hỏi ${this.currentQuestionIdx + 1}/${this.quizQuestions.length}`;
    this.quizTimer.textContent = `Điểm: ${this.quizScore}`;
    this.quizQuestionText.textContent = question.question;

    this.quizOptionsList.innerHTML = "";
    this.quizExplanationBox.style.display = "none";
    this.quizNextBtn.style.display = "none";

    question.options.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.className = "quiz-option-btn";
      btn.innerHTML = `<span class="opt-prefix" style="font-weight:700; margin-right: 8px;">${String.fromCharCode(65 + idx)}.</span> ${opt}`;
      btn.onclick = () => this.submitQuizAnswer(idx);
      this.quizOptionsList.appendChild(btn);
    });
  }

  submitQuizAnswer(selectedIndex) {
    const question = this.quizQuestions[this.currentQuestionIdx];
    const correctIndex = question.answer_index;
    const btns = this.quizOptionsList.querySelectorAll(".quiz-option-btn");

    btns.forEach((btn, idx) => {
      btn.disabled = true;
      if (idx === correctIndex) {
        btn.classList.add("correct");
        btn.innerHTML += ` <i class="fas fa-check-circle" style="margin-left: auto;"></i>`;
      }
      if (idx === selectedIndex && selectedIndex !== correctIndex) {
        btn.classList.add("incorrect");
        btn.innerHTML += ` <i class="fas fa-times-circle" style="margin-left: auto;"></i>`;
      }
    });

    const isCorrect = selectedIndex === correctIndex;
    if (isCorrect) {
      this.quizScore += Math.round(100 / this.quizQuestions.length);
    }
    
    this.quizAnswers.push({
      question: question.question,
      userAnswer: question.options[selectedIndex],
      correctAnswer: question.options[correctIndex],
      isCorrect,
      explanation: question.explanation
    });

    this.quizExplanationText.textContent = question.explanation;
    this.quizExplanationBox.style.display = "block";
    this.quizNextBtn.style.display = "block";
    this.quizTimer.textContent = `Điểm: ${this.quizScore}`;

    // Bind next button
    this.quizNextBtn.onclick = () => {
      this.currentQuestionIdx++;
      this.renderQuizQuestion();
    };
  }

  showQuizResults() {
    this.quizActiveScreen.style.display = "none";
    this.quizResultScreen.style.display = "block";

    this.quizScoreBadge.textContent = `${this.quizScore}%`;
    const correctCount = this.quizAnswers.filter((a) => a.isCorrect).length;
    this.quizScoreText.textContent = `Bạn đã trả lời đúng ${correctCount} trên tổng số ${this.quizQuestions.length} câu hỏi.`;

    // Render list of incorrect questions for review
    this.quizReviewList.innerHTML = "";
    const incorrectAnswers = this.quizAnswers.filter((a) => !a.isCorrect);
    
    if (incorrectAnswers.length > 0) {
      const title = document.createElement("h5");
      title.textContent = "Xem lại các câu trả lời chưa chính xác:";
      title.style.margin = "10px 0 6px 0";
      this.quizReviewList.appendChild(title);

      incorrectAnswers.forEach((ans) => {
        const item = document.createElement("div");
        item.className = "card";
        item.style.marginBottom = "8px";
        item.style.padding = "10px";
        item.style.borderLeft = "4px solid #ef4444";
        item.innerHTML = `
          <p style="font-weight:600; margin:0 0 6px 0; font-size: 0.88rem;">${ans.question}</p>
          <p style="margin: 0; font-size: 0.82rem; color: #ef4444;"><b>Câu trả lời của bạn:</b> ${ans.userAnswer}</p>
          <p style="margin: 2px 0 0 0; font-size: 0.82rem; color: #22c55e;"><b>Đáp án đúng:</b> ${ans.correctAnswer}</p>
          <p style="margin: 6px 0 0 0; font-size: 0.8rem; opacity: 0.8;"><b>Giải thích:</b> ${ans.explanation}</p>
        `;
        this.quizReviewList.appendChild(item);
      });
    }

    this.restartQuizBtn.onclick = () => this.startQuiz();
  }

  // === PRACTICE MODULE ===
  async initPractice(jobId) {
    if (this.currentPracticeJobId === jobId) return;
    this.currentPracticeJobId = jobId;
    this.practiceTasks = [];
    this.currentTaskIdx = 0;
    this.practiceTotalScore = 0;
    this.practiceAnswers = [];
    this.selectedPracticeDifficulty = "medium";

    this.practiceStartScreen.innerHTML = `
      <h4><i class="fas fa-terminal"></i> Thực hành Terminal Mini</h4>
      <p>Chọn cấp độ phù hợp. AI sẽ chấm điểm linh hoạt theo ngữ nghĩa.</p>
      <div class="difficulty-selector" id="practiceDifficultySelector">
        <div class="difficulty-card" data-difficulty="basic">
          <i class="fas fa-seedling"></i>
          <h5>Cơ bản</h5>
          <p>Gõ 1 lệnh đơn giản.</p>
        </div>
        <div class="difficulty-card active" data-difficulty="medium">
          <i class="fas fa-fire"></i>
          <h5>Trung bình</h5>
          <p>Kết hợp 2-3 lệnh, pipeline.</p>
        </div>
        <div class="difficulty-card" data-difficulty="advanced">
          <i class="fas fa-bolt"></i>
          <h5>Nâng cao</h5>
          <p>Viết script/config phức tạp.</p>
        </div>
      </div>
      <button id="startPracticeBtn" class="btn-primary" style="width: 100%; margin-top: 12px">Bắt đầu thực hành</button>
    `;
    this.startPracticeBtn = document.getElementById("startPracticeBtn");

    // Bind difficulty selector
    const diffSelector = document.getElementById("practiceDifficultySelector");
    if (diffSelector) {
      diffSelector.addEventListener("click", (e) => {
        const card = e.target.closest(".difficulty-card");
        if (!card) return;
        diffSelector.querySelectorAll(".difficulty-card").forEach(c => c.classList.remove("active"));
        card.classList.add("active");
        this.selectedPracticeDifficulty = card.dataset.difficulty;
      });
    }

    this.practiceStartScreen.style.display = "block";
    this.practiceActiveScreen.style.display = "none";
    this.practiceResultScreen.style.display = "none";
    this.practiceLoading.style.display = "none";

    this.startPracticeBtn.onclick = async () => {
      this.practiceStartScreen.style.display = "none";
      this.practiceLoading.style.display = "block";
      try {
        const practiceData = await apiService.getLessonPractice(jobId, this.selectedPracticeDifficulty);
        this.practiceTasks = practiceData;
        this.practiceLoading.style.display = "none";
        this.startPractice();
      } catch (err) {
        showToast("Không thể tải thực hành: " + err.message, "error");
        this.practiceStartScreen.style.display = "block";
        this.practiceLoading.style.display = "none";
      }
    };
  }

  startPractice() {
    this.currentTaskIdx = 0;
    this.practiceTotalScore = 0;
    this.practiceAnswers = [];
    this.practiceActiveScreen.style.display = "block";
    this.practiceResultScreen.style.display = "none";
    this.renderPracticeTask();
  }

  renderPracticeTask() {
    if (this.currentTaskIdx >= this.practiceTasks.length) {
      this.showPracticeResults();
      return;
    }

    const task = this.practiceTasks[this.currentTaskIdx];
    this.practiceTaskNum.textContent = `Bài tập ${this.currentTaskIdx + 1}/${this.practiceTasks.length} | Điểm: ${this.practiceTotalScore}`;
    this.practiceTaskTitle.textContent = task.title;
    this.practiceTaskQuestion.textContent = task.question;

    this.terminalInput.value = "";
    this.terminalInput.disabled = false;
    this.practiceHintBox.style.display = "none";
    this.practiceFeedbackBox.style.display = "none";
    this.practiceSubmitBtn.disabled = false;
    this.practiceNextBtn.style.display = "none";

    this.usedHint = false;

    // Bind Hint Button
    this.practiceHintBtn.onclick = () => {
      this.usedHint = true;
      this.practiceHintText.textContent = task.hint;
      this.practiceHintBox.style.display = "block";
    };

    // Bind Submit Button
    this.practiceSubmitBtn.onclick = async () => {
      const answer = this.terminalInput.value.trim();
      if (!answer) {
        showToast("Hãy nhập câu trả lời của bạn vào terminal trước!", "warning");
        return;
      }

      this.practiceSubmitBtn.disabled = true;
      this.terminalInput.disabled = true;
      
      this.practiceFeedbackTitle.textContent = "Đang chấm điểm bằng AI...";
      this.practiceFeedbackText.textContent = "AI đang kiểm tra cấu trúc lệnh và logic của bạn...";
      this.practiceFeedbackBox.className = "practice-feedback-box card";
      this.practiceFeedbackBox.style.display = "block";

      try {
        const evalResult = await apiService.evaluatePractice(task.question, task.expected_answer, answer);
        
        let score = evalResult.score || 0;
        if (this.usedHint) {
          score = Math.max(0, score - 20); // Penalty for using hint
        }
        
        this.practiceTotalScore += score;
        this.practiceAnswers.push({
          task: task.title,
          userAnswer: answer,
          eval: evalResult,
          hintUsed: this.usedHint,
          score
        });

        this.practiceFeedbackTitle.textContent = evalResult.passed 
          ? `Đã thông qua! Điểm: ${score}/100${this.usedHint ? ' (Đã trừ 20đ gợi ý)' : ''}` 
          : `Không thông qua! Điểm: ${score}/100`;
        
        this.practiceFeedbackText.textContent = evalResult.feedback;
        this.practiceFeedbackBox.className = evalResult.passed 
          ? "practice-feedback-box card passed" 
          : "practice-feedback-box card failed";

        this.practiceNextBtn.style.display = "block";
        this.practiceNextBtn.textContent = (this.currentTaskIdx + 1 === this.practiceTasks.length) ? "Xem kết quả" : "Bài tiếp theo";

      } catch (err) {
        showToast("Lỗi chấm điểm: " + err.message, "error");
        this.practiceSubmitBtn.disabled = false;
        this.terminalInput.disabled = false;
        this.practiceFeedbackBox.style.display = "none";
      }
    };

    this.practiceNextBtn.onclick = () => {
      this.currentTaskIdx++;
      this.renderPracticeTask();
    };
  }

  showPracticeResults() {
    this.practiceActiveScreen.style.display = "none";
    this.practiceResultScreen.style.display = "block";

    const maxScore = this.practiceTasks.length * 100;
    const avgScore = Math.round(this.practiceTotalScore / this.practiceTasks.length);
    this.practiceResultText.innerHTML = `
      Tổng điểm của bạn: <b>${this.practiceTotalScore}/${maxScore}</b> (Trung bình: ${avgScore}/100)<br><br>
      Hoàn thành xuất sắc bài tập thực hành!
    `;

    this.restartPracticeBtn.onclick = () => this.startPractice();
  }

  // === LAB MODULE ===

  /** Compute per-chapter completion stats */
  _getCompletionByChapter() {
    const stats = [];
    this.chapters.forEach((ch) => {
      const completedJobIds = [];
      let total = ch.lessons.length;
      ch.lessons.forEach((ls) => {
        const key = lessonKey(ch.chapter_id, ls.video_id);
        if (this.progress.isCompleted(key)) {
          const jid = this.progress.getJobId(key);
          if (jid) completedJobIds.push(jid);
        }
      });
      stats.push({
        chapterId: ch.chapter_id,
        chapterName: ch.chapter_name,
        totalLessons: total,
        completedLessons: completedJobIds.length,
        completedJobIds,
        isFullyCompleted: total > 0 && completedJobIds.length === total,
      });
    });
    return stats;
  }

  async initLab() {
    this.labStartScreen.style.display = "block";
    this.labActiveScreen.style.display = "none";
    this.labResultScreen.style.display = "none";
    this.labLoading.style.display = "none";

    const chapterStats = this._getCompletionByChapter();
    const chaptersWithProgress = chapterStats.filter(s => s.completedLessons > 0);
    const hasFullyCompletedChapter = chapterStats.some(s => s.isFullyCompleted);

    // No lessons completed at all
    if (chaptersWithProgress.length === 0) {
      this.labStartScreen.innerHTML = `
        <h4><i class="fas fa-network-wired"></i> Kịch bản Lab Tổng hợp</h4>
        <p style="color: var(--error);">Bạn chưa hoàn thành bài học nào trong khóa học này. Hãy học và dịch lồng tiếng ít nhất 1 bài để mở khóa Lab kịch bản.</p>
      `;
      return;
    }

    // Re-query DOM since we may have re-rendered
    this.labUnlockBanner = document.getElementById("labUnlockBanner");
    this.labForceUnlockBtn = document.getElementById("labForceUnlockBtn");
    this.labChapterSelector = document.getElementById("labChapterSelector");
    this.labChapterList = document.getElementById("labChapterList");
    this.labSelectAllChapters = document.getElementById("labSelectAllChapters");
    this.generateLabBtn = document.getElementById("generateLabBtn");

    // Determine unlock state
    if (hasFullyCompletedChapter || this.labUnlocked) {
      this.labUnlocked = true;
      if (this.labUnlockBanner) this.labUnlockBanner.style.display = "none";
      if (this.labChapterSelector) this.labChapterSelector.style.display = "block";
      if (this.generateLabBtn) this.generateLabBtn.disabled = false;
    } else {
      // Show unlock banner
      if (this.labUnlockBanner) this.labUnlockBanner.style.display = "flex";
      if (this.labChapterSelector) this.labChapterSelector.style.display = "none";
      if (this.generateLabBtn) this.generateLabBtn.disabled = true;

      // Force unlock button
      if (this.labForceUnlockBtn) {
        this.labForceUnlockBtn.onclick = () => {
          this.labUnlocked = true;
          if (this.labUnlockBanner) this.labUnlockBanner.style.display = "none";
          if (this.labChapterSelector) this.labChapterSelector.style.display = "block";
          if (this.generateLabBtn) this.generateLabBtn.disabled = false;
          this._renderLabChapterSelector(chaptersWithProgress);
          showToast("Lab đã được mở khóa sớm!", "success");
        };
      }
    }

    // Render chapter selector if unlocked
    if (this.labUnlocked) {
      this._renderLabChapterSelector(chaptersWithProgress);
    }

    // Generate lab button
    if (this.generateLabBtn) {
      this.generateLabBtn.onclick = async () => {
        // Collect selected job IDs
        const selectedJobIds = [];
        if (this.labChapterList) {
          const checkboxes = this.labChapterList.querySelectorAll("input[type='checkbox']:checked");
          checkboxes.forEach(cb => {
            const jobIds = JSON.parse(cb.dataset.jobIds || "[]");
            selectedJobIds.push(...jobIds);
          });
        }

        if (selectedJobIds.length === 0) {
          showToast("Hãy chọn ít nhất 1 chương để tạo Lab!", "warning");
          return;
        }

        this.labSelectedJobIds = selectedJobIds;
        this.labStartScreen.style.display = "none";
        this.labLoading.style.display = "block";
        try {
          const labData = await apiService.generateLab(selectedJobIds);
          this.labData = labData;
          this.labLoading.style.display = "none";
          this.startLab();
        } catch (err) {
          showToast("Không thể khởi tạo Lab: " + err.message, "error");
          this.labStartScreen.style.display = "block";
          this.labLoading.style.display = "none";
        }
      };
    }
  }

  _renderLabChapterSelector(chaptersWithProgress) {
    if (!this.labChapterList) return;
    this.labChapterList.innerHTML = "";

    chaptersWithProgress.forEach((stat) => {
      const ratio = stat.totalLessons > 0 ? (stat.completedLessons / stat.totalLessons) * 100 : 0;
      const item = document.createElement("label");
      item.className = "lab-chapter-item";
      item.innerHTML = `
        <input type="checkbox" checked data-chapter-id="${stat.chapterId}" data-job-ids='${JSON.stringify(stat.completedJobIds)}' />
        <div class="chapter-info">
          <span class="chapter-name" title="${stat.chapterName}">${stat.chapterName}</span>
          <span class="chapter-progress-text">${stat.completedLessons}/${stat.totalLessons} bài hoàn thành${stat.isFullyCompleted ? " ✓" : ""}</span>
        </div>
        <div class="chapter-mini-bar">
          <div class="chapter-mini-fill" style="width: ${ratio}%"></div>
        </div>
      `;
      this.labChapterList.appendChild(item);
    });

    // Select all checkbox
    if (this.labSelectAllChapters) {
      this.labSelectAllChapters.checked = true;
      this.labSelectAllChapters.onchange = () => {
        const checked = this.labSelectAllChapters.checked;
        this.labChapterList.querySelectorAll("input[type='checkbox']").forEach(cb => {
          cb.checked = checked;
        });
      };
    }
  }

  startLab() {
    this.currentLabStepIdx = 0;
    this.labAnswers = [];
    this.labStepAttempts = {};
    this.labStepHints = {};
    this.labActiveScreen.style.display = "block";
    this.labResultScreen.style.display = "none";

    this.labTitle.textContent = this.labData.title;
    this.labScenario.textContent = this.labData.scenario;

    this.renderLabStepsTimeline();
    this.renderLabStep();
  }

  renderLabStepsTimeline() {
    this.labRoadmap.innerHTML = "";
    this.labData.steps.forEach((step, idx) => {
      const node = document.createElement("div");
      node.className = "lab-step-node";
      node.textContent = idx + 1;
      
      if (idx === this.currentLabStepIdx) {
        node.classList.add("active");
      } else if (idx < this.currentLabStepIdx) {
        node.classList.add("completed");
      } else {
        node.classList.add("locked");
      }
      this.labRoadmap.appendChild(node);
    });
  }

  renderLabStep() {
    const step = this.labData.steps[this.currentLabStepIdx];
    const stepIdx = this.currentLabStepIdx;

    // Init attempt count for this step
    if (!this.labStepAttempts[stepIdx]) this.labStepAttempts[stepIdx] = 0;
    if (!this.labStepHints[stepIdx]) this.labStepHints[stepIdx] = 0;

    this.labStepTitle.textContent = `Bước ${stepIdx + 1}: ${step.title}`;
    this.labStepInstruction.textContent = step.instruction;

    // Show learning objective
    if (this.labLearningObjective && step.learning_objective) {
      this.labLearningObjective.style.display = "flex";
      this.labLearningObjectiveText.textContent = step.learning_objective;
    } else if (this.labLearningObjective) {
      this.labLearningObjective.style.display = "none";
    }

    // Show attempt badge
    if (this.labAttemptBadge) {
      this.labAttemptBadge.style.display = this.labStepAttempts[stepIdx] > 0 ? "inline" : "none";
      this.labAttemptBadge.textContent = `Lần ${this.labStepAttempts[stepIdx]}`;
    }

    this.labTerminalInput.value = "";
    this.labTerminalInput.disabled = false;
    this.labHintBox.style.display = "none";
    this.labFeedbackBox.style.display = "none";
    if (this.labMentorTipBox) this.labMentorTipBox.style.display = "none";
    this.labSubmitBtn.disabled = false;
    this.labNextBtn.style.display = "none";

    // Bind Hint Button (progressive)
    this.labHintBtn.onclick = async () => {
      this.labStepHints[stepIdx] = (this.labStepHints[stepIdx] || 0) + 1;
      const hintCount = this.labStepHints[stepIdx];

      this.labHintBtn.disabled = true;
      this.labHintBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang tải...';

      try {
        const hintResult = await apiService.getLabHint(
          step.instruction,
          step.expected_answer,
          step.hint || "",
          hintCount
        );

        this.labHintText.textContent = hintResult.hint;
        if (this.labHintLevel) {
          this.labHintLevel.textContent = `Gợi ý cấp ${hintResult.level || 1}: ${hintResult.message || ""}`;
        }
        this.labHintBox.style.display = "block";
      } catch (err) {
        // Fallback to static hint
        this.labHintText.textContent = step.hint || "Không có gợi ý cho bước này.";
        if (this.labHintLevel) this.labHintLevel.textContent = "";
        this.labHintBox.style.display = "block";
      } finally {
        this.labHintBtn.disabled = false;
        this.labHintBtn.innerHTML = '<i class="far fa-lightbulb"></i> Gợi ý';
      }
    };

    // Bind Submit Button
    this.labSubmitBtn.onclick = async () => {
      const answer = this.labTerminalInput.value.trim();
      if (!answer) {
        showToast("Vui lòng nhập câu trả lời vào terminal!", "warning");
        return;
      }

      this.labStepAttempts[stepIdx] = (this.labStepAttempts[stepIdx] || 0) + 1;
      const attemptCount = this.labStepAttempts[stepIdx];

      // Update attempt badge
      if (this.labAttemptBadge) {
        this.labAttemptBadge.style.display = "inline";
        this.labAttemptBadge.textContent = `Lần ${attemptCount}`;
      }

      this.labSubmitBtn.disabled = true;
      this.labTerminalInput.disabled = true;

      this.labFeedbackTitle.textContent = "🧑‍🏫 Mentor AI đang kiểm tra...";
      this.labFeedbackText.textContent = "Hệ thống đang phân tích logic và so sánh với nhiều cách giải...";
      this.labFeedbackBox.className = "lab-feedback-box card";
      this.labFeedbackBox.style.display = "block";
      if (this.labMentorTipBox) this.labMentorTipBox.style.display = "none";

      try {
        const evalResult = await apiService.evaluateLabStep(
          step.instruction,
          step.expected_answer,
          answer,
          step.alternative_approaches || null,
          attemptCount,
        );
        
        this.labFeedbackTitle.textContent = evalResult.passed 
          ? "✅ Chúc mừng! Đã thông qua bước này." 
          : "❌ Chưa vượt qua. Hãy xem lại gợi ý của Mentor.";
        
        this.labFeedbackText.textContent = evalResult.feedback;
        this.labFeedbackBox.className = evalResult.passed 
          ? "lab-feedback-box card passed" 
          : "lab-feedback-box card failed";

        // Show mentor tip
        if (this.labMentorTipBox && evalResult.mentor_tip) {
          this.labMentorTipText.textContent = evalResult.mentor_tip;
          this.labMentorTipBox.style.display = "block";
        }

        if (evalResult.passed) {
          this.labNextBtn.style.display = "block";
          this.labNextBtn.textContent = (this.currentLabStepIdx + 1 === this.labData.steps.length) ? "Hoàn thành Lab" : "Bước tiếp theo";
        } else {
          this.labSubmitBtn.disabled = false;
          this.labTerminalInput.disabled = false;
        }

      } catch (err) {
        showToast("Lỗi kiểm tra: " + err.message, "error");
        this.labSubmitBtn.disabled = false;
        this.labTerminalInput.disabled = false;
        this.labFeedbackBox.style.display = "none";
      }
    };

    this.labNextBtn.onclick = () => {
      this.currentLabStepIdx++;
      if (this.currentLabStepIdx >= this.labData.steps.length) {
        this.showLabResults();
      } else {
        this.renderLabStepsTimeline();
        this.renderLabStep();
      }
    };
  }

  showLabResults() {
    this.labActiveScreen.style.display = "none";
    this.labResultScreen.style.display = "block";

    // Render summary table
    if (this.labSummaryTable) {
      let html = `
        <div class="lab-summary-row header">
          <span>#</span>
          <span>Bước</span>
          <span>Số lần thử</span>
          <span>Gợi ý</span>
        </div>
      `;
      this.labData.steps.forEach((step, idx) => {
        const attempts = this.labStepAttempts[idx] || 1;
        const hints = this.labStepHints[idx] || 0;
        html += `
          <div class="lab-summary-row">
            <span class="step-num">${idx + 1}</span>
            <span class="step-name" title="${step.title}">${step.title}</span>
            <span class="attempts-count">${attempts} lần</span>
            <span class="hints-count">${hints > 0 ? hints + " lần" : "—"}</span>
          </div>
        `;
      });
      this.labSummaryTable.innerHTML = html;
    }

    this.restartLabBtn.onclick = () => this.initLab();
  }
}

export { ProgressTracker, CourseStudyComponent };
