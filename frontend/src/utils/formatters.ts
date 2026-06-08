/**
 * Format a duration in milliseconds to "mm:ss" string.
 * e.g. 0 -> "00:00", 61000 -> "01:01", 3661000 -> "61:01"
 */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/**
 * Format a file size in bytes to a human-readable string.
 * e.g. 500 -> "500 B", 1200000 -> "1.2 MB"
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  } else if (bytes < 1024 * 1024) {
    const kb = bytes / 1024
    return `${kb % 1 === 0 ? kb.toFixed(0) : kb.toFixed(1)} KB`
  } else if (bytes < 1024 * 1024 * 1024) {
    const mb = bytes / (1024 * 1024)
    return `${mb % 1 === 0 ? mb.toFixed(0) : mb.toFixed(1)} MB`
  } else {
    const gb = bytes / (1024 * 1024 * 1024)
    return `${gb % 1 === 0 ? gb.toFixed(0) : gb.toFixed(1)} GB`
  }
}

/**
 * Format an ISO date string (or any Date-parseable string) to a human-readable date.
 * e.g. "2024-01-15T10:30:00Z" -> "Jan 15, 2024"
 */
export function formatDate(dateStr: string): string {
  const date = new Date(dateStr)
  if (isNaN(date.getTime())) {
    return dateStr
  }
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}
