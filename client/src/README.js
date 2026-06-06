/**
 * Client Configuration & API Documentation
 *
 * This file serves as a quick reference for the refactored client architecture.
 */

// ============ API Configuration ============
// Location: src/config/index.js
//
// Centralized API configuration with:
// - Base URL: http://localhost:8000
// - All endpoint constants
// - UI constants (timeouts, sizes, formats)
// - Validation rules
// - Message strings

// ============ Services ============

// 1. API Service (src/services/apiService.js)
//    - Handles all HTTP requests
//    - Centralized error handling
//    - Methods:
//      * uploadFiles(video, srt, audioOnly)
//      * getStatus(jobId)
//      * downloadResult(jobId)
//      * subscribeToProgress(jobId) - SSE
//      * getDriveStatus()
//      * processDriveFiles(videoId, srtId, sourceType, audioOnly)
//      * generateLearningContent(jobId)

// 2. Job Service (src/services/jobService.js)
//    - Manages job lifecycle
//    - SSE subscription & updates
//    - Job state tracking
//    - Methods:
//      * startJob(jobData)
//      * subscribeToProgress(jobId)
//      * updateJob(jobId, data)
//      * getJob(jobId)
//      * deleteJob(jobId)

// 3. Storage Service (src/services/storageService.js)
//    - localStorage management
//    - History persistence
//    - User preferences
//    - Methods:
//      * getHistory(), saveHistory()
//      * addToHistory(), updateInHistory(), deleteFromHistory()
//      * getPreferences(), savePreferences()

// ============ Components ============

// 1. UploadComponent (src/components/uploadComponent.js)
//    - File upload UI handling
//    - Drag & drop support
//    - File validation
//    - Form submission

// 2. ProgressComponent (src/components/progressComponent.js)
//    - Real-time progress display
//    - Progress bar updates
//    - Job monitoring

// 3. HistoryComponent (src/components/historyComponent.js)
//    - Display job history
//    - Download results
//    - Generate learning content
//    - Delete jobs

// 4. DriveComponent (src/components/driveComponent.js)
//    - Google Drive authentication
//    - File listing & selection
//    - Process Drive files

// ============ Utilities ============

// 1. UI Utilities (src/utils/ui.js)
//    - showToast(message, type, duration)
//    - showLoading(element, visible)
//    - formatFileSize(bytes)
//    - formatDuration(ms)
//    - validateFile(file, options)
//    - showConfirmDialog(title, message, callback)

// 2. Helpers (src/utils/helpers.js)
//    - debounce(func, delay)
//    - throttle(func, limit)
//    - sleep(ms)
//    - extractDriveFileId(url)
//    - parseSRTDuration(srtText)
//    - isInViewport(element)
//    - copyToClipboard(text)

// ============ Usage Example ============

// Import and use:
//
// import apiService from "./src/services/apiService.js";
// import jobService from "./src/services/jobService.js";
// import { showToast } from "./src/utils/ui.js";
//
// async function uploadVideo() {
//   try {
//     // Upload files
//     const response = await apiService.uploadFiles(videoFile, srtFile, false);
//
//     // Start job tracking
//     const job = await jobService.startJob(response);
//
//     // Subscribe to progress
//     jobService.subscribeToProgress(response.job_id);
//
//     // Show feedback
//     showToast("Upload successful!", "success");
//   } catch (error) {
//     showToast("Error: " + error.message, "error");
//   }
// }

// ============ Module Initialization ============
//
// src/app.js (entry point)
// - Initializes all components
// - Sets up error handling
// - Manages UI interactions
// - Handles theme switching
// - Window.vidlearnApp access for debugging

export { default } from "./src/app.js";
