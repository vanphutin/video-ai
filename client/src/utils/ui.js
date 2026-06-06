/**
 * UI Utilities - Toast, Modals, Notifications
 */

/**
 * Show toast notification
 */
export function showToast(message, type = "info", duration = 3500) {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;

  const icons = {
    success: "fa-check-circle",
    error: "fa-times-circle",
    info: "fa-info-circle",
    warning: "fa-exclamation-circle",
  };

  const colors = {
    success: "var(--accent-emerald-light)",
    error: "#f87171",
    info: "var(--accent-blue-light)",
    warning: "#fbbf24",
  };

  toast.innerHTML = `
    <i class="fas ${icons[type] || icons.info}" style="color: ${colors[type] || colors.info}"></i>
    ${message}
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(100px)";
    toast.style.transition = "all .3s ease";
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

/**
 * Show loading indicator
 */
export function showLoading(element, visible = true) {
  if (visible) {
    element.classList.add("loading");
    element.setAttribute("aria-busy", "true");
  } else {
    element.classList.remove("loading");
    element.setAttribute("aria-busy", "false");
  }
}

/**
 * Format file size
 */
export function formatFileSize(bytes) {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i];
}

/**
 * Format duration
 */
export function formatDuration(ms) {
  if (!ms) return "0s";
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) {
    return `${hours}h ${minutes % 60}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  }
  return `${seconds}s`;
}

/**
 * Validate file
 */
export function validateFile(file, options = {}) {
  const {
    maxSize = 2 * 1024 * 1024 * 1024,
    allowedTypes = [],
    allowedExtensions = [],
  } = options;

  if (maxSize && file.size > maxSize) {
    return {
      valid: false,
      error: `Tệp quá lớn. Tối đa ${formatFileSize(maxSize)}`,
    };
  }

  if (allowedTypes.length && !allowedTypes.includes(file.type)) {
    return {
      valid: false,
      error: `Định dạng tệp không được hỗ trợ`,
    };
  }

  if (allowedExtensions.length) {
    const ext = file.name.split(".").pop().toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      return {
        valid: false,
        error: `Phần mở rộng .${ext} không được hỗ trợ`,
      };
    }
  }

  return { valid: true };
}

/**
 * Show confirmation dialog
 */
export function showConfirmDialog(title, message, onConfirm) {
  if (confirm(`${title}\n\n${message}`)) {
    onConfirm();
  }
}
