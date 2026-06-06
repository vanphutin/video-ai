/**
 * Client-side module exports for backward compatibility
 * Re-exports new modular structure
 */

// Config
export { default as CONFIG } from "./src/config/index.js";

// Services
export { default as apiService } from "./src/services/apiService.js";
export { default as jobService } from "./src/services/jobService.js";
export { default as storageService } from "./src/services/storageService.js";

// Components
export { UploadComponent } from "./src/components/uploadComponent.js";
export { ProgressComponent } from "./src/components/progressComponent.js";
export { HistoryComponent } from "./src/components/historyComponent.js";
export { DriveComponent } from "./src/components/driveComponent.js";
export { CourseStudyComponent } from "./src/components/courseStudyComponent.js";

// Utils
export * from "./src/utils/ui.js";
export * from "./src/utils/helpers.js";
