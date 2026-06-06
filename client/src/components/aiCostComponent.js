import { showToast } from "../utils/ui.js";
import apiService from "../services/apiService.js";

export class AiCostComponent {
  constructor() {
    this.modal = document.getElementById("aiCostModal");
    this.openBtn = document.getElementById("openAiCostBtn");
    this.closeBtn = document.getElementById("closeAiCostModalBtn");
    
    // Tab selectors
    this.tabStatsBtn = document.getElementById("costTabStatsBtn");
    this.tabKeysBtn = document.getElementById("costTabKeysBtn");
    this.tabContents = {
      "cost-stats": document.getElementById("cost-tab-stats"),
      "cost-keys": document.getElementById("cost-tab-keys")
    };

    // Cost stats elements
    this.inputTokensEl = document.getElementById("costInputTokens");
    this.outputTokensEl = document.getElementById("costOutputTokens");
    this.totalUSDEl = document.getElementById("costTotalUSD");
    this.totalVNDEl = document.getElementById("costTotalVND");
    
    // Chart
    this.stackedBarEl = document.getElementById("costStackedBar");
    this.legendRowEl = document.getElementById("costLegendRow");

    // Filter controls
    this.filterModelEl = document.getElementById("filterCostModel");
    this.filterFeatureEl = document.getElementById("filterCostFeature");
    this.sortLogsEl = document.getElementById("sortCostLogs");
    this.tableBodyEl = document.getElementById("costLogsTableBody");
    this.emptyStateEl = document.getElementById("costLogsEmptyState");
    
    // Actions
    this.resetBtn = document.getElementById("resetCostStatsBtn");
    this.keysForm = document.getElementById("customApiKeysForm");
    this.saveKeysBtn = document.getElementById("saveApiKeysBtn");

    // API Key inputs
    this.inputOpenAI = document.getElementById("inputKeyOpenAI");
    this.inputGroq = document.getElementById("inputKeyGroq");
    this.inputGemini = document.getElementById("inputKeyGemini");

    // API Key badges
    this.badgeOpenAI = document.getElementById("keyBadgeOpenAI");
    this.badgeGroq = document.getElementById("keyBadgeGroq");
    this.badgeGemini = document.getElementById("keyBadgeGemini");

    // Cache logs list
    this.cachedLogs = [];

    this.init();
  }

  init() {
    if (!this.modal || !this.openBtn) {
      console.warn("[AI COST COMPONENT] HTML elements not found!");
      return;
    }

    this.initEvents();
    console.log("✓ AiCostComponent initialized");
  }

  initEvents() {
    // Open/Close Modal
    this.openBtn.addEventListener("click", () => {
      this.modal.style.display = "flex";
      this.fetchStats();
    });

    if (this.closeBtn) {
      this.closeBtn.addEventListener("click", () => {
        this.modal.style.display = "none";
      });
    }

    // Modal click overlay
    this.modal.addEventListener("click", (e) => {
      if (e.target === this.modal) {
        this.modal.style.display = "none";
      }
    });

    // Sub-tab toggling
    this.tabStatsBtn.addEventListener("click", () => this.switchTab("cost-stats"));
    this.tabKeysBtn.addEventListener("click", () => this.switchTab("cost-keys"));

    // Reset stats
    if (this.resetBtn) {
      this.resetBtn.addEventListener("click", () => this.resetStats());
    }

    // Filters and sorting
    const updateLogs = () => this.renderLogs();
    this.filterModelEl.addEventListener("change", updateLogs);
    this.filterFeatureEl.addEventListener("change", updateLogs);
    this.sortLogsEl.addEventListener("change", updateLogs);

    // Save Keys Form
    if (this.keysForm) {
      this.keysForm.addEventListener("submit", (e) => {
        e.preventDefault();
        this.saveKeys();
      });
    }

    // Eye toggle button handlers
    document.querySelectorAll(".toggle-password-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.dataset.target;
        const targetInput = document.getElementById(targetId);
        if (targetInput) {
          const type = targetInput.type === "password" ? "text" : "password";
          targetInput.type = type;
          btn.innerHTML = type === "password" ? '<i class="far fa-eye"></i>' : '<i class="far fa-eye-slash"></i>';
        }
      });
    });
  }

  switchTab(tabId) {
    // Update buttons active class
    if (tabId === "cost-stats") {
      this.tabStatsBtn.classList.add("active");
      this.tabKeysBtn.classList.remove("active");
      this.tabContents["cost-stats"].style.display = "flex";
      this.tabContents["cost-keys"].style.display = "none";
    } else {
      this.tabStatsBtn.classList.remove("active");
      this.tabKeysBtn.classList.add("active");
      this.tabContents["cost-stats"].style.display = "none";
      this.tabContents["cost-keys"].style.display = "block";
    }
  }

  async fetchStats() {
    try {
      const data = await apiService.request("/api/token-manager/stats");
      this.updateUI(data);
    } catch (e) {
      console.error("[AI COST COMPONENT] Failed to fetch stats:", e);
      showToast("Lỗi đồng bộ chi phí AI", "error");
    }
  }

  updateUI(data) {
    const stats = data.stats;
    const keysStatus = data.keys_status;

    // Tokens & overall cost
    this.inputTokensEl.textContent = stats.total_prompt_tokens.toLocaleString();
    this.outputTokensEl.textContent = stats.total_completion_tokens.toLocaleString();
    this.totalUSDEl.textContent = `$${stats.total_cost_usd.toFixed(4)}`;
    this.totalVNDEl.textContent = `${Math.round(stats.total_cost_vnd).toLocaleString()}đ`;

    // Cache logs list
    this.cachedLogs = stats.logs || [];

    // Render list
    this.renderLogs();

    // Render stacked chart
    this.renderChart();

    // API Keys state
    this.updateKeyStatus(keysStatus);
  }

  renderLogs() {
    const modelFilter = this.filterModelEl.value;
    const featureFilter = this.filterFeatureEl.value;
    const sortVal = this.sortLogsEl.value;

    let filtered = [...this.cachedLogs];

    // Filter by model
    if (modelFilter !== "all") {
      filtered = filtered.filter(log => log.model.toLowerCase().includes(modelFilter.toLowerCase()));
    }

    // Filter by feature keywords
    if (featureFilter !== "all") {
      filtered = filtered.filter(log => {
        const featureStr = (log.feature || "").toLowerCase();
        if (featureFilter === "quiz") {
          return featureStr.includes("trắc nghiệm");
        } else if (featureFilter === "practice") {
          return featureStr.includes("thực hành") && !featureStr.includes("mentor");
        } else if (featureFilter === "lab") {
          return featureStr.includes("mentor") || featureStr.includes("lab");
        } else if (featureFilter === "rewriter") {
          return featureStr.includes("lồng tiếng") || featureStr.includes("dịch");
        }
        return true;
      });
    }

    // Sort logs
    filtered.sort((a, b) => {
      if (sortVal === "time-desc") {
        return new Date(b.timestamp) - new Date(a.timestamp);
      } else if (sortVal === "cost-desc") {
        return b.cost_usd - a.cost_usd;
      } else if (sortVal === "tokens-desc") {
        return b.total_tokens - a.total_tokens;
      }
      return 0;
    });

    // Populate Table
    this.tableBodyEl.innerHTML = "";
    if (filtered.length === 0) {
      this.emptyStateEl.style.display = "block";
      return;
    }
    
    this.emptyStateEl.style.display = "none";
    
    filtered.forEach(log => {
      const date = new Date(log.timestamp);
      const timeStr = date.toLocaleTimeString("vi-VN", {hour: '2-digit', minute:'2-digit'}) + " " + date.toLocaleDateString("vi-VN", {day: '2-digit', month: '2-digit'});
      
      const tr = document.createElement("tr");
      tr.style.borderBottom = "1px solid rgba(255, 255, 255, 0.04)";
      
      // Feature styling
      let iconHtml = '<i class="fas fa-robot" style="margin-right: 6px; color: var(--text-muted);"></i>';
      const feature = log.feature || "Không rõ";
      if (feature.includes("trắc nghiệm")) iconHtml = '<i class="fas fa-tasks" style="margin-right: 6px; color: #3b82f6;"></i>';
      else if (feature.includes("thực hành")) iconHtml = '<i class="fas fa-terminal" style="margin-right: 6px; color: #a855f7;"></i>';
      else if (feature.includes("Mentor")) iconHtml = '<i class="fas fa-network-wired" style="margin-right: 6px; color: #10b981;"></i>';
      else if (feature.includes("Lồng tiếng") || feature.includes("giọng nói") || feature.includes("TTS")) iconHtml = '<i class="fas fa-microphone" style="margin-right: 6px; color: #f59e0b;"></i>';

      tr.innerHTML = `
        <td style="padding: 10px 12px; font-size: 0.78rem; color: var(--text-muted);">${timeStr}</td>
        <td style="padding: 10px 12px; font-weight: 600; color: #fff;">${iconHtml}${feature}</td>
        <td style="padding: 10px 12px; font-family: monospace; font-size: 0.78rem; color: var(--text-secondary);">${log.model}</td>
        <td style="padding: 10px 12px; text-align: right; color: var(--text-secondary); font-size: 0.8rem;">
          In: <b style="color:var(--accent-blue-light)">${log.prompt_tokens}</b> / Out: <b style="color:var(--accent-emerald-light)">${log.completion_tokens}</b>
        </td>
        <td style="padding: 10px 12px; text-align: right; font-weight: 700;">
          <div style="color: var(--accent-light);">$${log.cost_usd.toFixed(4)}</div>
          <div style="font-size: 0.7rem; color: var(--text-muted); font-weight: 500;">${Math.round(log.cost_vnd).toLocaleString()}đ</div>
        </td>
      `;
      this.tableBodyEl.appendChild(tr);
    });
  }

  renderChart() {
    // Group costs by feature category
    const totals = {
      quiz: 0,
      practice: 0,
      lab: 0,
      rewriter: 0,
      other: 0
    };
    
    let sumCost = 0;
    
    this.cachedLogs.forEach(log => {
      const cost = log.cost_usd;
      const feat = (log.feature || "").toLowerCase();
      sumCost += cost;
      
      if (feat.includes("trắc nghiệm")) totals.quiz += cost;
      else if (feat.includes("thực hành") && !feat.includes("mentor")) totals.practice += cost;
      else if (feat.includes("mentor") || feat.includes("lab")) totals.lab += cost;
      else if (feat.includes("lồng tiếng") || feat.includes("dịch") || feat.includes("tts") || feat.includes("giọng nói")) totals.rewriter += cost;
      else totals.other += cost;
    });

    this.stackedBarEl.innerHTML = "";
    this.legendRowEl.innerHTML = "";

    if (sumCost === 0) {
      this.stackedBarEl.innerHTML = '<div style="width: 100%; height: 100%; background: rgba(255,255,255,0.05); text-align: center; font-size: 0.7rem; line-height: 10px; color: var(--text-muted);">Chưa có dữ liệu chi phí</div>';
      return;
    }

    const segments = [
      { key: "quiz", name: "Trắc nghiệm", class: "segment-quiz", color: "#3b82f6" },
      { key: "practice", name: "Thực hành", class: "segment-practice", color: "#a855f7" },
      { key: "lab", name: "AI Mentor Lab", class: "segment-lab", color: "#10b981" },
      { key: "rewriter", name: "Lồng tiếng Việt", class: "segment-rewriter", color: "#f59e0b" },
      { key: "other", name: "Khác", class: "segment-other", color: "#64748b" }
    ];

    segments.forEach(seg => {
      const cost = totals[seg.key];
      const pct = sumCost > 0 ? (cost / sumCost) * 100 : 0;
      
      if (pct > 0) {
        // Bar segment
        const el = document.createElement("div");
        el.className = `cost-bar-segment ${seg.class}`;
        el.style.width = `${pct}%`;
        el.title = `${seg.name}: ${pct.toFixed(1)}% ($${cost.toFixed(4)})`;
        this.stackedBarEl.appendChild(el);
      }
      
      // Legend entry
      const legend = document.createElement("div");
      legend.style.display = "flex";
      legend.style.alignItems = "center";
      legend.style.gap = "6px";
      legend.innerHTML = `
        <span style="width: 8px; height: 8px; border-radius: 50%; background: ${seg.color}; display: inline-block;"></span>
        <span>${seg.name}: <b>${pct.toFixed(1)}%</b> ($${cost.toFixed(3)})</span>
      `;
      this.legendRowEl.appendChild(legend);
    });
  }

  updateKeyStatus(status) {
    const updateBadge = (badgeEl, isConfigured, masked) => {
      if (isConfigured) {
        badgeEl.textContent = "Đang kích hoạt";
        badgeEl.className = "key-status-badge badge-active";
        badgeEl.title = `Masked: ${masked}`;
      } else {
        badgeEl.textContent = "Chưa cấu hình";
        badgeEl.className = "key-status-badge badge-missing";
        badgeEl.title = "";
      }
    };

    updateBadge(this.badgeOpenAI, status.OPENAI_API_KEY.is_configured, status.OPENAI_API_KEY.masked);
    updateBadge(this.badgeGroq, status.GROQ_API_KEY.is_configured, status.GROQ_API_KEY.masked);
    updateBadge(this.badgeGemini, status.GEMINI_API_KEY.is_configured, status.GEMINI_API_KEY.masked);
    
    // Pre-populate input placeholders if key is active
    this.inputOpenAI.placeholder = status.OPENAI_API_KEY.is_configured ? `${status.OPENAI_API_KEY.masked} (Đã cấu hình)` : "sk-...";
    this.inputGroq.placeholder = status.GROQ_API_KEY.is_configured ? `${status.GROQ_API_KEY.masked} (Đã cấu hình)` : "gsk_...";
    this.inputGemini.placeholder = status.GEMINI_API_KEY.is_configured ? `${status.GEMINI_API_KEY.masked} (Đã cấu hình)` : "AIzaSy...";
  }

  async saveKeys() {
    const payload = {};
    
    // Only send key if user actually typed a new value (non-empty)
    const oKey = this.inputOpenAI.value.trim();
    const gKey = this.inputGroq.value.trim();
    const gemKey = this.inputGemini.value.trim();
    
    if (oKey) payload.OPENAI_API_KEY = oKey;
    if (gKey) payload.GROQ_API_KEY = gKey;
    if (gemKey) payload.GEMINI_API_KEY = gemKey;

    if (Object.keys(payload).length === 0) {
      showToast("Vui lòng nhập khóa API mới để lưu", "info");
      return;
    }

    try {
      this.saveKeysBtn.disabled = true;
      this.saveKeysBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang lưu...';

      const data = await apiService.request("/api/token-manager/keys", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      showToast(data.message || "Cấu hình API Key thành công", "success");
      
      // Clear input fields
      this.inputOpenAI.value = "";
      this.inputGroq.value = "";
      this.inputGemini.value = "";
      
      // Refresh stats to fetch newly masked values
      await this.fetchStats();
    } catch (e) {
      console.error("[AI COST COMPONENT] Failed to save keys:", e);
      showToast("Không thể lưu cấu hình khóa API", "error");
    } finally {
      this.saveKeysBtn.disabled = false;
      this.saveKeysBtn.innerHTML = '<i class="fas fa-save"></i> Lưu cấu hình';
    }
  }

  async resetStats() {
    if (!confirm("Bạn có chắc chắn muốn xóa toàn bộ lịch sử sử dụng và reset counters về 0? Hành động này không thể hoàn tác.")) {
      return;
    }

    try {
      const data = await apiService.request("/api/token-manager/reset", { method: "POST" });
      showToast(data.message || "Đã reset số liệu thành công", "success");
      this.fetchStats();
    } catch (e) {
      console.error("[AI COST COMPONENT] Failed to reset stats:", e);
      showToast("Lỗi đặt lại thống kê chi phí", "error");
    }
  }
}
