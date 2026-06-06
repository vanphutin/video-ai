/**
 * API Configuration
 */

export const CONFIG = {
  API_URL: "http://localhost:8000",
  API_ENDPOINTS: {
    // Health
    HEALTH: "/health",

    // Upload
    UPLOAD: "/api/upload",

    // Processing
    STATUS: "/api/status",
    DOWNLOAD: "/api/download",
    EVENTS: "/api/events",

    // Google Drive
    DRIVE_STATUS: "/api/drive/status",
    DRIVE_AUTH_URL: "/api/drive/auth_url",
    DRIVE_CALLBACK: "/api/drive/callback",
    DRIVE_LIST: "/api/drive/list",
    DRIVE_PROCESS: "/api/drive/process",
    DRIVE_LOGOUT: "/api/drive/logout",
    DRIVE_SCAN_COURSE: "/api/drive/scan-course",

    // Learning
    LEARN: "/api/learn",
  },

  // UI Constants
  TOAST_DURATION: 3500,
  PROGRESS_POLL_INTERVAL: 500,

  // File validation
  MAX_VIDEO_SIZE: 2 * 1024 * 1024 * 1024, // 2GB
  SUPPORTED_VIDEO_FORMATS: ["mp4", "mov", "mkv", "avi", "flv", "wmv"],

  // Processing messages
  MESSAGES: {
    UPLOAD_SUCCESS: "Tệp tải lên thành công!",
    PROCESSING_START: "Bắt đầu xử lý...",
    PROCESSING_ERROR: "Lỗi xử lý, vui lòng thử lại",
    DOWNLOAD_READY: "Tệp đã sẵn sàng tải xuống",
    COMPLETED: "Hoàn thành!",
    INVALID_FILE: "Tệp không hợp lệ",
    NETWORK_ERROR: "Lỗi mạng, vui lòng kiểm tra kết nối",
  },
};

export default CONFIG;
