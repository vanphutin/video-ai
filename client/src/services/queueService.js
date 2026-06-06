import apiService from "./apiService.js";
import jobService from "./jobService.js";
import storageService from "./storageService.js";

class QueueService {
  constructor() {
    this.queue = [];
    this.activeItem = null;
    this.isProcessing = false;
    this.loadFromStorage();
  }

  /**
   * Load queue from localStorage
   */
  loadFromStorage() {
    try {
      console.log("[QueueService Debug] storageService is:", storageService);
      const saved = storageService.getItem("vidlearn_queue");
      if (saved) {
        const rawQueue = JSON.parse(saved);
        this.queue = rawQueue.map(item => {
          // Local uploads lose their File reference after reload
          if (item.type === "upload" && (item.status === "pending" || item.status === "processing")) {
            return {
              ...item,
              status: "failed",
              message: "Mất file do tải lại trang"
            };
          }
          return item;
        });
      }
    } catch (e) {
      console.error("Failed to load queue from storage:", e);
      this.queue = [];
    }
  }

  /**
   * Save queue metadata to localStorage
   */
  saveToStorage() {
    try {
      // Filter out non-serializable properties (like fileData File objects)
      const serializable = this.queue.map(item => {
        const { fileData, ...rest } = item;
        return rest;
      });
      storageService.setItem("vidlearn_queue", JSON.stringify(serializable));
    } catch (e) {
      console.error("Failed to save queue to storage:", e);
    }
  }

  /**
   * Get queue configuration settings from localStorage
   */
  getQueueSettings() {
    try {
      const saved = storageService.getItem("vidlearn_queue_settings");
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error("Failed to load queue settings:", e);
    }
    return {
      audioOnly: false,
      ttsEngine: "edge",
      ttsVoice: "vi-VN-HoaiMyNeural"
    };
  }

  /**
   * Save queue configuration settings to localStorage
   */
  saveQueueSettings(settings) {
    try {
      storageService.setItem("vidlearn_queue_settings", JSON.stringify(settings));
    } catch (e) {
      console.error("Failed to save queue settings:", e);
    }
  }

  /**
   * Add a new item to the queue
   */
  addToQueue(itemData) {
    const settings = this.getQueueSettings();
    const id = "q_" + Date.now() + "_" + Math.random().toString(36).substr(2, 5);
    
    // Fallback to queue defaults if not specified explicitly
    const ttsEngine = itemData.ttsEngine !== undefined && itemData.ttsEngine !== null ? itemData.ttsEngine : settings.ttsEngine;
    const ttsVoice = itemData.ttsVoice !== undefined && itemData.ttsVoice !== null ? itemData.ttsVoice : settings.ttsVoice;
    const audioOnly = itemData.audioOnly !== undefined && itemData.audioOnly !== null ? itemData.audioOnly : settings.audioOnly;

    const newItem = {
      id,
      name: itemData.name,
      type: itemData.type, // 'drive' | 'upload' | 'course'
      status: "pending",
      progress: 0,
      message: "Chờ xử lý...",
      chapterId: itemData.chapterId || null,
      videoId: itemData.videoId || null,
      srtId: itemData.srtId || null,
      audioOnly: audioOnly,
      ttsEngine: ttsEngine,
      ttsVoice: ttsVoice,
      fileData: itemData.fileData || null, // in-memory File objects
      jobId: null
    };

    this.queue.push(newItem);
    this.saveToStorage();
    this.notifyUpdate();

    // Auto start the queue loop if not running
    if (!this.isProcessing) {
      this.startQueue();
    }

    return newItem;
  }

  /**
   * Start the queue processing loop
   */
  startQueue() {
    if (this.isProcessing) return;
    this.isProcessing = true;
    this.processNext();
  }

  /**
   * Process the next pending job in the queue
   */
  async processNext() {
    if (!this.isProcessing) return;

    const nextItem = this.queue.find(item => item.status === "pending");
    if (!nextItem) {
      this.isProcessing = false;
      this.activeItem = null;
      this.notifyUpdate();
      return;
    }

    this.activeItem = nextItem;
    nextItem.status = "processing";
    nextItem.progress = 0;
    nextItem.message = "Đang kết nối...";
    this.notifyUpdate();
    this.saveToStorage();

    try {
      let response;
      if (nextItem.type === "drive" || nextItem.type === "course") {
        response = await apiService.processDriveFiles(
          nextItem.videoId,
          nextItem.srtId,
          nextItem.type === "course" ? "explorer" : "explore",
          nextItem.audioOnly,
          nextItem.ttsEngine,
          nextItem.ttsVoice
        );
      } else if (nextItem.type === "upload") {
        response = await apiService.uploadFiles(
          nextItem.fileData.videoFile,
          nextItem.fileData.srtFile,
          nextItem.audioOnly,
          nextItem.ttsEngine,
          nextItem.ttsVoice
        );
      }

      nextItem.jobId = response.job_id;
      this.notifyUpdate();
      this.saveToStorage();

      // Register job with jobService to start tracking
      await jobService.startJob(response);

      // Start tracking loop
      this.trackActiveJob(nextItem);

    } catch (error) {
      console.error("Failed to start queue job:", error);
      nextItem.status = "failed";
      nextItem.message = error.message || "Lỗi khởi tạo";
      this.activeItem = null;
      this.notifyUpdate();
      this.saveToStorage();

      // Proceed to the next item
      setTimeout(() => this.processNext(), 1500);
    }
  }

  /**
   * Track progress of the active job
   */
  trackActiveJob(item) {
    const checkInterval = setInterval(() => {
      const job = jobService.getJob(item.jobId);
      if (job) {
        item.progress = job.progress || 0;
        item.message = job.message || "Đang xử lý...";
        
        if (job.status === "completed" || job.status === "error" || job.status === "cancelled") {
          clearInterval(checkInterval);
          
          item.status = job.status === "completed" ? "completed" : (job.status === "cancelled" ? "cancelled" : "failed");
          
          if (item.status === "completed") {
            // Add to history
            storageService.addToHistory(item.jobId, {
              name: item.name,
              audioOnly: item.audioOnly,
              ttsEngine: item.ttsEngine,
              ttsVoice: item.ttsVoice
            });
            
            // Dispatch event for Course Study Component to update checkmark
            if (item.type === "course") {
              window.dispatchEvent(new CustomEvent("vidlearn:courseJobCompleted", {
                detail: { chapterId: item.chapterId, videoId: item.videoId, jobId: item.jobId }
              }));
            }
          }

          this.activeItem = null;
          this.notifyUpdate();
          this.saveToStorage();

          // Process next job
          setTimeout(() => this.processNext(), 1500);
        } else {
          this.notifyUpdate();
        }
      }
    }, 1000);
  }

  /**
   * Cancel or remove an item from the queue
   */
  async cancelQueueItem(itemId) {
    const item = this.queue.find(i => i.id === itemId);
    if (!item) return;

    if (item.status === "processing" && item.jobId) {
      try {
        item.status = "cancelled";
        item.message = "Đang hủy...";
        this.notifyUpdate();
        
        await apiService.request(`/api/cancel/${item.jobId}`, {
          method: "POST"
        });
      } catch (error) {
        console.error("Error cancelling queued job:", error);
      }
    } else {
      this.queue = this.queue.filter(i => i.id !== itemId);
      this.saveToStorage();
      this.notifyUpdate();
    }
  }

  /**
   * Clear all non-processing items, and cancel the running one if present
   */
  async clearQueue() {
    const processingItem = this.queue.find(item => item.status === "processing");
    
    if (processingItem) {
      await this.cancelQueueItem(processingItem.id);
    }
    
    this.queue = [];
    this.activeItem = null;
    this.isProcessing = false;
    this.saveToStorage();
    this.notifyUpdate();
  }

  /**
   * Notify subscribers that the queue has updated
   */
  notifyUpdate() {
    window.dispatchEvent(new CustomEvent("vidlearn:queueUpdated", {
      detail: { queue: this.queue }
    }));
  }

  getQueue() {
    return this.queue;
  }
}

export default new QueueService();
