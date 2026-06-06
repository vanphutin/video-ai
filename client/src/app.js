/**
 * Main Application Entry Point
 * Initializes all components and manages the app lifecycle
 */

import { UploadComponent } from "./components/uploadComponent.js";
import { ProgressComponent } from "./components/progressComponent.js";
import { HistoryComponent } from "./components/historyComponent.js";
import { DriveComponent } from "./components/driveComponent.js";
import { CourseStudyComponent } from "./components/courseStudyComponent.js";
import { AiCostComponent } from "./components/aiCostComponent.js";
import QueueComponent from "./components/queueComponent.js";
import storageService from "./services/storageService.js";
import { showToast } from "./utils/ui.js";

export default class VidLearnApp {
  constructor() {
    this.components = {};
    this.init();
  }

  /**
   * Initialize application
   */
  async init() {
    console.log("🚀 VidLearn AI - Initializing...");

    try {
      this.setupErrorHandling();
      
      console.log("[VidLearnApp Debug] storageService is:", storageService);
      // Load SQLite backed preferences and settings
      await storageService.init();
      
      this.initComponents();
      this.setupUIInteractions();
      this.setupTheme();
      this.restoreState();

      console.log("✅ VidLearn AI - Ready!");
      showToast("VidLearn AI sẵn sàng!", "success", 2000);
    } catch (error) {
      console.error("❌ Initialization error:", error);
      showToast("Lỗi khởi tạo ứng dụng", "error");
    }
  }

  /**
   * Setup global error handling
   */
  setupErrorHandling() {
    window.addEventListener("error", (event) => {
      console.error("🔥 Global error:", event.error);
      showToast("Lỗi hệ thống: " + event.error?.message, "error");
    });

    window.addEventListener("unhandledrejection", (event) => {
      console.error("🔥 Unhandled rejection:", event.reason);
      showToast("Lỗi bất ngờ, vui lòng thử lại", "error");
    });
  }

  /**
   * Initialize all components
   */
  initComponents() {
    this.components.upload = new UploadComponent();
    this.components.progress = new ProgressComponent();
    this.components.history = new HistoryComponent();
    this.components.drive = new DriveComponent();
    this.components.courseStudy = new CourseStudyComponent();
    this.components.aiCost = new AiCostComponent();
    this.components.queue = new QueueComponent();

    console.log("✓ Components initialized:", Object.keys(this.components));
  }

  /**
   * Setup UI interactions
   */
  setupUIInteractions() {
    this.setupSidebar();
    this.setupModals();
    this.setupNavigation();
    this.setupTabSwitch();
    this.setupJobEvents();
    this.setupGlobalTtsSelectors();
    this.setupQueueButton();
  }

  /**
   * Setup Add to Queue button and sync disabled state from startBtn
   */
  setupQueueButton() {
    const startBtn = document.getElementById("startBtn");
    const addToQueueBtn = document.getElementById("addToQueueBtn");

    if (startBtn && addToQueueBtn) {
      // Sync initial state
      addToQueueBtn.disabled = startBtn.disabled;

      // Sync subsequent changes using MutationObserver
      const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
          if (mutation.attributeName === "disabled") {
            addToQueueBtn.disabled = startBtn.disabled;
          }
        });
      });
      observer.observe(startBtn, { attributes: true });

      // Click handler
      addToQueueBtn.addEventListener("click", () => {
        const activeTab = document.querySelector(".tab-btn.active")?.dataset.tab;
        if (activeTab === "drive") {
          this.components.drive.addToQueue();
        } else if (activeTab === "local") {
          this.components.upload.addToQueue();
        }
      });
    }
  }

  /**
   * Setup global TTS engine and voice selectors
   */
  setupGlobalTtsSelectors() {
    const globalTtsEngineSelect = document.getElementById("globalTtsEngineSelect");
    const globalTtsVoiceSelect = document.getElementById("globalTtsVoiceSelect");
    if (globalTtsEngineSelect && globalTtsVoiceSelect) {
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

      const populateVoices = (engine) => {
        globalTtsVoiceSelect.innerHTML = "";
        const list = TTS_VOICES[engine] || [];
        list.forEach(v => {
          const opt = document.createElement("option");
          opt.value = v.value;
          opt.textContent = v.label;
          globalTtsVoiceSelect.appendChild(opt);
        });
      };

      // Populate initially
      populateVoices(globalTtsEngineSelect.value);

      globalTtsEngineSelect.addEventListener("change", () => {
        populateVoices(globalTtsEngineSelect.value);
      });
    }
  }

  /**
   * Setup sidebar toggle
   */
  setupSidebar() {
    const sidebarToggle = document.getElementById("sidebarToggle");
    const sidebar = document.getElementById("historySidebar");
    const overlay = document.getElementById("sidebarOverlay");

    if (sidebarToggle && sidebar) {
      sidebarToggle.addEventListener("click", () => {
        sidebar.classList.toggle("open");
        overlay?.classList.toggle("show");
      });
    }

    if (overlay) {
      overlay.addEventListener("click", () => {
        sidebar?.classList.remove("open");
        overlay.classList.remove("show");
      });
    }

    // Close sidebar on navigation
    document.addEventListener("click", (e) => {
      if (
        !e.target.closest(".history-sidebar") &&
        !e.target.closest(".sidebar-toggle")
      ) {
        sidebar?.classList.remove("open");
        overlay?.classList.remove("show");
      }
    });
  }

  /**
   * Setup modal interactions
   */
  setupModals() {
    // Close buttons
    document.querySelectorAll(".modal-close").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const modal = e.target.closest(".modal");
        if (modal) {
          modal.style.display = "none";
        }
      });
    });

    // Click outside modal to close
    document.querySelectorAll(".modal").forEach((modal) => {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) {
          modal.style.display = "none";
        }
      });
    });
  }

  /**
   * Setup navigation
   */
  setupNavigation() {
    const navBtns = document.querySelectorAll("[data-nav]");
    const sections = document.querySelectorAll("[data-section]");

    navBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetSection = btn.dataset.nav;

        // Update active button
        navBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");

        // Show target section
        sections.forEach((section) => {
          section.style.display =
            section.dataset.section === targetSection ? "block" : "none";
        });
      });
    });
  }

  /**
   * Sync start button state when switching main tabs (Local / Drive)
   */
  setupTabSwitch() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const drive = this.components.drive;
        const upload = this.components.upload;
        const tab = btn.dataset.tab;
        const startBtn = document.getElementById("startBtn");
        if (!startBtn) return;

        if (tab === "drive") {
          startBtn.disabled = true; // drive component manages its own state
          drive?._updateStartBtn?.();
        } else {
          upload?.updateStartButton?.();
        }
      });
    });
  }

  /**
   * Listen for custom job events from DriveComponent
   */
  setupJobEvents() {
    window.addEventListener("vidlearn:jobStarted", (e) => {
      const { jobId } = e.detail;
      // Show progress section
      const uploadSection = document.getElementById("uploadSection");
      const progressSection = document.getElementById("progressSection");
      if (uploadSection) uploadSection.style.display = "none";
      if (progressSection) progressSection.style.display = "";
      this.components.progress?.setActiveJob?.(jobId);
    });
  }

  /**
   * Setup theme (light/dark)
   */
  setupTheme() {    const themeToggle = document.getElementById("themeToggle");
    if (themeToggle) {
      const savedTheme = storageService.getPreferences().theme || "light";
      document.documentElement.setAttribute("data-theme", savedTheme);

      themeToggle.addEventListener("click", () => {
        const currentTheme =
          document.documentElement.getAttribute("data-theme");
        const newTheme = currentTheme === "light" ? "dark" : "light";

        document.documentElement.setAttribute("data-theme", newTheme);
        const prefs = storageService.getPreferences();
        storageService.savePreferences({ ...prefs, theme: newTheme });
      });
    }
  }

  /**
   * Get component by name
   */
  getComponent(name) {
    return this.components[name];
  }

  /**
   * Cleanup and destroy app
   */
  destroy() {
    Object.values(this.components).forEach((component) => {
      if (component.destroy) {
        component.destroy();
      }
    });
    console.log("🛑 VidLearn AI - Destroyed");
  }

  restoreState() {
    const inCourseMode = storageService.getItem("vidlearn_course_mode") === "true";
    const courseFolderId = storageService.getItem("vidlearn_course_folder_id");
    const courseFolderName = storageService.getItem("vidlearn_course_folder_name");

    if (inCourseMode && courseFolderId) {
      setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent("vidlearn:enterCourseMode", {
            detail: { folderId: courseFolderId, folderName: courseFolderName },
          })
        );
      }, 200);
    }
  }
}

// Initialize app when DOM is ready
document.addEventListener("DOMContentLoaded", () => {
  window.vidlearnApp = new VidLearnApp();
});

// Cleanup on unload
window.addEventListener("beforeunload", () => {
  if (window.vidlearnApp) {
    window.vidlearnApp.destroy();
  }
});
