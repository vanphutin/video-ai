import apiService from "./apiService.js";

class StorageService {
  constructor() {
    this.prefix = "vidlearn_";
    this.kvCache = {};
  }

  /**
   * Initialize cache from server-side key-value store
   */
  async init() {
    try {
      const data = await apiService.request("/api/kv");
      this.kvCache = data || {};
      console.log("[StorageService] Initialized cache from server-side SQLite:", Object.keys(this.kvCache).length, "keys loaded.");
    } catch (error) {
      console.warn("[StorageService] Failed to load key-value store from server. Using local memory fallback:", error);
      this.kvCache = {};
    }
  }

  /**
   * Get item synchronously from cache
   */
  getItem(key) {
    const val = this.kvCache[key];
    return val !== undefined ? val : null;
  }

  /**
   * Set item in cache and asynchronously save to server
   */
  setItem(key, value) {
    const strValue = String(value);
    this.kvCache[key] = strValue;
    
    // Write-through to SQLite asynchronously
    apiService.request("/api/kv", {
      method: "POST",
      body: JSON.stringify({ key, value: strValue })
    }).catch(error => {
      console.error(`[StorageService] Failed to sync key '${key}' to server SQLite:`, error);
    });
  }

  /**
   * Remove item from cache and asynchronously delete on server
   */
  removeItem(key) {
    delete this.kvCache[key];
    
    // Write-through to SQLite asynchronously
    apiService.request(`/api/kv/${key}`, {
      method: "DELETE"
    }).catch(error => {
      console.error(`[StorageService] Failed to delete key '${key}' on server SQLite:`, error);
    });
  }

  /**
   * Clear all keys matching prefix
   */
  clear() {
    const keysToClear = Object.keys(this.kvCache).filter(k => k.startsWith(this.prefix));
    keysToClear.forEach(key => {
      this.removeItem(key);
    });
  }

  // ================= Preferences =================
  getPreferences() {
    const raw = this.getItem(this.prefix + "preferences");
    try {
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  savePreferences(prefs) {
    this.setItem(this.prefix + "preferences", JSON.stringify(prefs));
  }

  // ================= Legacy History Fallbacks =================
  // History is now primarily managed via the backend /api/history database table,
  // but we keep these wrappers mapped to our key-value store to avoid any interface breakages.
  getHistory() {
    const raw = this.getItem(this.prefix + "history");
    try {
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  saveHistory(history) {
    this.setItem(this.prefix + "history", JSON.stringify(history));
  }

  addToHistory(jobId, jobData) {
    const history = this.getHistory();
    if (!history.find((h) => h.id === jobId)) {
      history.unshift({
        id: jobId,
        ...jobData,
        date: new Date().toLocaleString("vi-VN"),
        status: "processing",
      });
      this.saveHistory(history);
    }
  }

  updateInHistory(jobId, updates) {
    const history = this.getHistory();
    const item = history.find((h) => h.id === jobId);
    if (item) {
      Object.assign(item, updates);
      this.saveHistory(history);
    }
  }

  deleteFromHistory(jobId) {
    let history = this.getHistory();
    history = history.filter((h) => h.id !== jobId);
    this.saveHistory(history);
  }
}

export default new StorageService();
