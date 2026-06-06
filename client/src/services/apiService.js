/**
 * API Service - Centralized API calls
 */

import CONFIG from "../config/index.js";

class ApiService {
  constructor() {
    this.baseUrl = CONFIG.API_URL;
  }

  /**
   * Generic fetch wrapper with error handling
   */
  async request(endpoint, options = {}) {
    const url = `${this.baseUrl}${endpoint}`;
    const defaultOptions = {
      headers: {
        "Content-Type": "application/json",
      },
      ...options,
    };

    try {
      const response = await fetch(url, defaultOptions);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `HTTP ${response.status}`);
      }

      // Handle different response types
      const contentType = response.headers.get("content-type");
      if (contentType?.includes("application/json")) {
        return await response.json();
      }
      return response;
    } catch (error) {
      console.error(`API Error [${endpoint}]:`, error);
      throw error;
    }
  }

  // ============ Upload ============
  async uploadFiles(videoFile, srtFile, audioOnly = false, ttsEngine = "edge", ttsVoice = null) {
    const formData = new FormData();
    if (videoFile) formData.append("video", videoFile);
    formData.append("srt", srtFile);
    formData.append("audio_only", audioOnly);
    formData.append("tts_engine", ttsEngine);
    if (ttsVoice) formData.append("tts_voice", ttsVoice);

    return this.request(CONFIG.API_ENDPOINTS.UPLOAD, {
      method: "POST",
      headers: {}, // Let browser set Content-Type for FormData
      body: formData,
    });
  }

  // ============ Processing ============
  async getStatus(jobId) {
    return this.request(`${CONFIG.API_ENDPOINTS.STATUS}/${jobId}`);
  }

  async downloadResult(jobId) {
    const response = await fetch(
      `${this.baseUrl}${CONFIG.API_ENDPOINTS.DOWNLOAD}/${jobId}`,
    );
    if (!response.ok) throw new Error("Download failed");
    return response;
  }

  // ============ SSE Progress ============
  subscribeToProgress(jobId) {
    return new EventSource(
      `${this.baseUrl}${CONFIG.API_ENDPOINTS.EVENTS}/${jobId}`,
    );
  }

  // ============ Google Drive ============
  async getDriveStatus() {
    return this.request(CONFIG.API_ENDPOINTS.DRIVE_STATUS);
  }

  async getAuthUrl() {
    return this.request(CONFIG.API_ENDPOINTS.DRIVE_AUTH_URL);
  }

  async listDriveFiles(folderId = "root") {
    return this.request(
      `${CONFIG.API_ENDPOINTS.DRIVE_LIST}?folder_id=${folderId}`,
    );
  }

  async processDriveFiles(videoId, srtId, sourceType, audioOnly = false, ttsEngine = "edge", ttsVoice = null) {
    return this.request(CONFIG.API_ENDPOINTS.DRIVE_PROCESS, {
      method: "POST",
      body: JSON.stringify({
        video_id_or_url: videoId,
        srt_id_or_url: srtId,
        source_type: sourceType,
        audio_only: audioOnly,
        tts_engine: ttsEngine,
        tts_voice: ttsVoice,
      }),
    });
  }


  async logoutDrive() {
    return this.request(CONFIG.API_ENDPOINTS.DRIVE_LOGOUT, { method: "POST" });
  }

  async scanCourse(folderId, offset = 0, limit = 1) {
    return this.request(
      `${CONFIG.API_ENDPOINTS.DRIVE_SCAN_COURSE}?folder_id=${encodeURIComponent(folderId)}&offset=${offset}&limit=${limit}`
    );
  }

  // ============ Learning ============
  async generateLearningContent(jobId) {
    return this.request(`${CONFIG.API_ENDPOINTS.LEARN}/${jobId}`);
  }

  async getLessonQuiz(jobId, difficulty = "medium") {
    return this.request(`/api/learn/${jobId}/quiz?difficulty=${difficulty}`);
  }

  async getLessonPractice(jobId, difficulty = "medium") {
    return this.request(`/api/learn/${jobId}/practice?difficulty=${difficulty}`);
  }

  async evaluatePractice(question, expectedAnswer, userInput) {
    return this.request("/api/learn/practice/evaluate", {
      method: "POST",
      body: JSON.stringify({ question, expected_answer: expectedAnswer, user_input: userInput })
    });
  }

  async generateLab(jobIds) {
    return this.request("/api/learn/lab/generate", {
      method: "POST",
      body: JSON.stringify({ job_ids: jobIds })
    });
  }

  async evaluateLabStep(instruction, expectedAnswer, userInput, alternativeApproaches = null, attemptCount = 1) {
    return this.request("/api/learn/lab/evaluate", {
      method: "POST",
      body: JSON.stringify({
        instruction,
        expected_answer: expectedAnswer,
        user_input: userInput,
        alternative_approaches: alternativeApproaches,
        attempt_count: attemptCount,
      })
    });
  }

  async getLabHint(instruction, expectedAnswer, hint, attemptCount = 1) {
    return this.request("/api/learn/lab/hint", {
      method: "POST",
      body: JSON.stringify({
        instruction,
        expected_answer: expectedAnswer,
        hint,
        attempt_count: attemptCount,
      })
    });
  }

  // ============ History ============
  async getHistory() {
    return this.request("/api/history");
  }

  async deleteJob(jobId) {
    return this.request(`/api/jobs/${jobId}`, {
      method: "DELETE"
    });
  }

  async changeVoice(jobId, ttsEngine, ttsVoice = null) {
    return this.request(`/api/jobs/${jobId}/change-voice`, {
      method: "POST",
      body: JSON.stringify({ tts_engine: ttsEngine, tts_voice: ttsVoice }),
    });
  }
}

export default new ApiService();
