/**
 * Confirmation Modal Utility
 * Shows a summary of job configuration before submission
 */

const ENGINE_LABELS = {
  edge: "Edge TTS (Miễn phí & Ổn định)",
  azure: "Azure TTS (Tính phí AI - Chất lượng cao)",
  openai: "OpenAI TTS (Tính phí AI)"
};

const VOICE_LABELS = {
  "vi-VN-HoaiMyNeural": "Hoài My (Nữ Việt Nam)",
  "vi-VN-NamMinhNeural": "Nam Minh (Nam Việt Nam)",
  "en-US-EmmaNeural": "Emma (Nữ Tiếng Anh)",
  "en-US-BrianNeural": "Brian (Nam Tiếng Anh)",
  alloy: "Alloy (Trung tính)",
  echo: "Echo (Trầm ấm)",
  fable: "Fable (Mạnh mẽ)",
  onyx: "Onyx (Ấm áp)",
  nova: "Nova (Năng động)",
  shimmer: "Shimmer (Trong trẻo)"
};

/**
 * Show confirmation modal with summary items
 * @param {Array<{icon: string, label: string, value: string, highlight?: boolean}>} items
 * @returns {Promise<boolean>} resolves true if confirmed, false if cancelled
 */
export function showJobConfirmation(items) {
  return new Promise((resolve) => {
    const modal = document.getElementById("confirmJobModal");
    const content = document.getElementById("confirmJobSummaryContent");
    const confirmBtn = document.getElementById("confirmJobBtn");
    const cancelBtn = document.getElementById("cancelConfirmJobBtn");
    const closeBtn = document.getElementById("closeConfirmJobModalBtn");

    if (!modal || !content || !confirmBtn) {
      resolve(true);
      return;
    }

    content.innerHTML = items
      .map(
        (item) => `
      <div style="display:flex;align-items:center;gap:12px;padding:10px 14px;background:rgba(255,255,255,0.03);border-radius:10px;border:1px solid rgba(255,255,255,0.06);">
        <i class="${item.icon}" style="color:${item.highlight ? "var(--accent-emerald,#10b981)" : "var(--accent-light,#5d5fee)"};font-size:.95rem;width:20px;text-align:center;flex-shrink:0;"></i>
        <div style="display:flex;flex-direction:column;gap:2px;flex:1;min-width:0;">
          <span style="color:var(--text-secondary,#94a3b8);font-size:.75rem;">${item.label}</span>
          <span style="color:#fff;font-size:.88rem;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${item.value}">${item.value}</span>
        </div>
      </div>`
      )
      .join("");

    modal.style.display = "flex";

    const cleanup = () => {
      confirmBtn.removeEventListener("click", onConfirm);
      cancelBtn?.removeEventListener("click", onCancel);
      closeBtn?.removeEventListener("click", onCancel);
      modal.removeEventListener("click", onOverlay);
      modal.style.display = "none";
    };

    const onConfirm = () => { cleanup(); resolve(true); };
    const onCancel = () => { cleanup(); resolve(false); };
    const onOverlay = (e) => { if (e.target === modal) { cleanup(); resolve(false); } };

    confirmBtn.addEventListener("click", onConfirm);
    cancelBtn?.addEventListener("click", onCancel);
    closeBtn?.addEventListener("click", onCancel);
    modal.addEventListener("click", onOverlay);
  });
}

export function getEngineLabel(engine) {
  return ENGINE_LABELS[engine] || engine;
}

export function getVoiceLabel(voice) {
  return VOICE_LABELS[voice] || voice || "Mặc định";
}
