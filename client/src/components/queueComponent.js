import queueService from "../services/queueService.js";
import { showToast } from "../utils/ui.js";

class QueueComponent {
  constructor() {
    this.queueList = document.getElementById("queueList");
    this.clearQueueBtn = document.getElementById("clearQueueBtn");
    
    this.courseQueueList = document.getElementById("courseQueueList");
    this.clearCourseQueueBtn = document.getElementById("clearCourseQueueBtn");
    
    this.init();
  }

  init() {
    // Listen to queue updates
    window.addEventListener("vidlearn:queueUpdated", () => {
      this.render();
    });

    const clearAction = () => {
      if (confirm("Bạn có chắc chắn muốn xóa toàn bộ hàng đợi và hủy tiến trình đang chạy?")) {
        queueService.clearQueue();
      }
    };

    // Clear queue button listener
    if (this.clearQueueBtn) {
      this.clearQueueBtn.addEventListener("click", clearAction);
    }
    if (this.clearCourseQueueBtn) {
      this.clearCourseQueueBtn.addEventListener("click", clearAction);
    }

    // Queue Settings Modal logic
    const modal = document.getElementById("queueSettingsModal");
    const openBtn = document.getElementById("queueSettingsBtn");
    const closeBtn = document.getElementById("closeQueueSettingsModalBtn");
    const cancelBtn = document.getElementById("cancelQueueSettingsBtn");
    const saveBtn = document.getElementById("saveQueueSettingsBtn");
    
    const modeSelect = document.getElementById("queueDefaultModeSelect");
    const engineSelect = document.getElementById("queueDefaultEngineSelect");
    const voiceSelect = document.getElementById("queueDefaultVoiceSelect");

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

    const populateVoices = (engine, activeVoice = null) => {
      if (!voiceSelect) return;
      voiceSelect.innerHTML = "";
      const list = TTS_VOICES[engine] || [];
      list.forEach(v => {
        const opt = document.createElement("option");
        opt.value = v.value;
        opt.textContent = v.label;
        if (activeVoice && v.value === activeVoice) {
          opt.selected = true;
        }
        voiceSelect.appendChild(opt);
      });
    };

    if (openBtn && modal) {
      openBtn.addEventListener("click", () => {
        const currentSettings = queueService.getQueueSettings();
        
        if (modeSelect) modeSelect.value = currentSettings.audioOnly ? "audio" : "video";
        if (engineSelect) engineSelect.value = currentSettings.ttsEngine || "edge";
        
        populateVoices(engineSelect ? engineSelect.value : "edge", currentSettings.ttsVoice);
        
        modal.style.display = "flex";
      });
    }

    if (engineSelect) {
      engineSelect.addEventListener("change", (e) => {
        populateVoices(e.target.value);
      });
    }

    const closeModal = () => {
      if (modal) modal.style.display = "none";
    };

    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (cancelBtn) cancelBtn.addEventListener("click", closeModal);

    if (saveBtn) {
      saveBtn.addEventListener("click", () => {
        const audioOnly = modeSelect ? (modeSelect.value === "audio") : false;
        const ttsEngine = engineSelect ? engineSelect.value : "edge";
        const ttsVoice = voiceSelect ? voiceSelect.value : null;

        queueService.saveQueueSettings({
          audioOnly,
          ttsEngine,
          ttsVoice
        });

        showToast("Đã lưu cấu hình hàng đợi mặc định!", "success");
        closeModal();
      });
    }

    // Initial render
    this.render();
  }

  render() {
    const queue = queueService.getQueue();
    const targets = [
      { listEl: this.queueList, clearBtnEl: this.clearQueueBtn },
      { listEl: this.courseQueueList, clearBtnEl: this.clearCourseQueueBtn }
    ];

    targets.forEach(({ listEl, clearBtnEl }) => {
      if (!listEl) return;

      if (queue.length === 0) {
        listEl.innerHTML = `
          <div class="queue-empty" style="color: var(--text-muted); font-size: 0.8rem; text-align: center; padding: 1rem; border: 1px dashed var(--border-glass); border-radius: var(--radius-sm);">
            Hàng đợi trống.
          </div>
        `;
        if (clearBtnEl) clearBtnEl.style.display = "none";
        return;
      }

      if (clearBtnEl) clearBtnEl.style.display = "block";

      listEl.innerHTML = queue.map(item => {
        let statusText = "Chờ xử lý...";
        let statusClass = "status-pending";
        
        if (item.status === "processing") {
          statusText = `Đang lồng tiếng (${item.progress}%)`;
          statusClass = "status-processing";
        } else if (item.status === "completed") {
          statusText = "Đã hoàn thành";
          statusClass = "status-completed";
        } else if (item.status === "failed") {
          statusText = item.message || "Lỗi";
          statusClass = "status-error";
        } else if (item.status === "cancelled") {
          statusText = "Đã hủy";
          statusClass = "status-error";
        }

        const isProcessing = item.status === "processing";

        return `
          <div class="queue-item" data-id="${item.id}" style="padding: 0.8rem; background: var(--bg-glass); border: 1px solid ${isProcessing ? "var(--accent)" : "var(--border-glass)"}; border-radius: var(--radius-sm); position: relative; display: flex; flex-direction: column; gap: 6px; transition: var(--transition);">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 6px;">
              <div style="display: flex; flex-direction: column; min-width: 0; flex: 1;">
                <span class="queue-item-name" style="font-weight: 600; font-size: 0.8rem; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${item.name}">${item.name}</span>
                <div style="display: flex; align-items: center; gap: 6px; margin-top: 2px;">
                  <span class="queue-status-badge ${statusClass}" style="padding: 1px 4px; border-radius: 4px; font-size: 0.65rem; font-weight: 700; text-transform: uppercase;">
                    ${statusText}
                  </span>
                  ${item.audioOnly ? '<span style="font-size:0.65rem; color:var(--text-muted);"><i class="fas fa-music"></i> Audio</span>' : ""}
                </div>
              </div>
              <button class="btn-delete-queue-item" data-id="${item.id}" style="background: none; border: none; color: var(--text-muted); cursor: pointer; padding: 4px; border-radius: 4px; transition: var(--transition); font-size: 0.78rem;" title="Xóa">
                <i class="fas fa-times"></i>
              </button>
            </div>
            ${isProcessing ? `
            <div class="queue-progress-container" style="width: 100%; height: 4px; background: rgba(255,255,255,0.06); border-radius: 2px; overflow: hidden; margin-top: 2px;">
              <div class="queue-progress-bar" style="width: ${item.progress}%; height: 100%; background: linear-gradient(90deg, var(--accent), var(--accent-blue)); transition: width 0.3s ease;"></div>
            </div>
            ` : ""}
          </div>
        `;
      }).join("");

      // Bind delete listeners
      const deleteBtns = listEl.querySelectorAll(".btn-delete-queue-item");
      deleteBtns.forEach(btn => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const itemId = btn.dataset.id;
          const item = queue.find(i => i.id === itemId);
          
          let confirmMsg = "Bạn có chắc chắn muốn xóa bài học này khỏi hàng đợi?";
          if (item && item.status === "processing") {
            confirmMsg = "Tiến trình này đang chạy. Bạn có chắc muốn hủy và xóa nó?";
          }
          
          if (confirm(confirmMsg)) {
            queueService.cancelQueueItem(itemId);
          }
        });
      });
    });
  }
}

export default QueueComponent;
