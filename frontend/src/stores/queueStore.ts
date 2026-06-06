import { create } from 'zustand'
import type { QueueItem, QueueItemStatus, QueueSettings } from '../types/queue'
import type { TTSEngine } from '../types'
import { uploadFiles } from '../api/upload'
import { processDriveFiles } from '../api/drive'
import { createSSEConnection } from '../api/processing'

const QUEUE_KEY = 'vidlearn_queue'
const SETTINGS_KEY = 'vidlearn_queue_settings'

function loadFromStorage(): QueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY)
    if (!raw) return []
    const parsed: QueueItem[] = JSON.parse(raw)
    // Local uploads lose File reference on reload — mark as failed
    return parsed.map((item) => {
      if (item.type === 'upload' && (item.status === 'pending' || item.status === 'processing')) {
        return { ...item, status: 'failed' as QueueItemStatus, message: 'Mất file do tải lại trang' }
      }
      return item
    })
  } catch { return [] }
}

function saveToStorage(queue: QueueItem[]) {
  try {
    const serializable = queue.map(({ fileData: _fd, ...rest }) => rest)
    localStorage.setItem(QUEUE_KEY, JSON.stringify(serializable))
  } catch { /* ignore */ }
}

function loadSettings(): QueueSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    return raw ? JSON.parse(raw) : { audioOnly: false, ttsEngine: 'edge', ttsVoice: 'vi-VN-HoaiMyNeural' }
  } catch { return { audioOnly: false, ttsEngine: 'edge', ttsVoice: 'vi-VN-HoaiMyNeural' } }
}

function saveSettings(s: QueueSettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)) } catch { /* ignore */ }
}

interface QueueState {
  queue: QueueItem[]
  isProcessing: boolean
  settings: QueueSettings

  // Actions
  addToQueue: (item: Omit<QueueItem, 'id' | 'status' | 'progress' | 'message' | 'jobId'>) => QueueItem
  cancelItem: (id: string) => Promise<void>
  clearQueue: () => Promise<void>
  getSettings: () => QueueSettings
  saveQueueSettings: (s: QueueSettings) => void
  _updateItem: (id: string, patch: Partial<QueueItem>) => void
}

export const useQueueStore = create<QueueState>((set, get) => ({
  queue: loadFromStorage(),
  isProcessing: false,
  settings: loadSettings(),

  addToQueue(itemData) {
    const settings = get().settings
    const id = 'q_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)

    const newItem: QueueItem = {
      id,
      status: 'pending',
      progress: 0,
      message: 'Chờ xử lý...',
      jobId: null,
      ...itemData,
      ttsEngine: itemData.ttsEngine ?? settings.ttsEngine,
      ttsVoice: itemData.ttsVoice ?? settings.ttsVoice,
      audioOnly: itemData.audioOnly ?? settings.audioOnly,
    }

    const queue = [...get().queue, newItem]
    set({ queue })
    saveToStorage(queue)
    notifyUpdate(queue)

    if (!get().isProcessing) {
      processNext(get, set)
    }

    return newItem
  },

  async cancelItem(id) {
    const item = get().queue.find((i) => i.id === id)
    if (!item) return

    if (item.status === 'processing' && item.jobId) {
      try {
        await fetch(`/api/cancel/${item.jobId}`, { method: 'POST' })
      } catch { /* ignore */ }
      get()._updateItem(id, { status: 'cancelled', message: 'Đã hủy' })
    } else {
      const queue = get().queue.filter((i) => i.id !== id)
      set({ queue })
      saveToStorage(queue)
      notifyUpdate(queue)
    }
  },

  async clearQueue() {
    const processing = get().queue.find((i) => i.status === 'processing')
    if (processing) await get().cancelItem(processing.id)
    const queue: QueueItem[] = []
    set({ queue, isProcessing: false })
    saveToStorage(queue)
    notifyUpdate(queue)
  },

  getSettings: () => get().settings,

  saveQueueSettings(s) {
    set({ settings: s })
    saveSettings(s)
  },

  _updateItem(id, patch) {
    const queue = get().queue.map((i) => i.id === id ? { ...i, ...patch } : i)
    set({ queue })
    saveToStorage(queue)
    notifyUpdate(queue)
  },
}))

function notifyUpdate(queue: QueueItem[]) {
  window.dispatchEvent(new CustomEvent('vidlearn:queueUpdated', { detail: { queue } }))
}

async function processNext(
  get: () => QueueState,
  set: (partial: Partial<QueueState>) => void,
) {
  const next = get().queue.find((i) => i.status === 'pending')
  if (!next) { set({ isProcessing: false }); return }

  set({ isProcessing: true })
  get()._updateItem(next.id, { status: 'processing', progress: 0, message: 'Đang kết nối...' })

  try {
    let jobId: string

    if (next.type === 'drive' || next.type === 'course') {
      const res = await processDriveFiles({
        video_id_or_url: next.videoId ?? '',
        srt_id_or_url: next.srtId ?? '',
        source_type: next.type === 'course' ? 'explorer' : 'explorer',
        audio_only: next.audioOnly,
        tts_engine: next.ttsEngine as TTSEngine,
        tts_voice: next.ttsVoice,
      })
      jobId = res.job_id
    } else {
      if (!next.fileData?.srtFile) throw new Error('Mất file SRT')
      const res = await uploadFiles({
        video: next.fileData.videoFile ?? undefined,
        srt: next.fileData.srtFile,
        audioOnly: next.audioOnly,
        ttsEngine: next.ttsEngine,
        ttsVoice: next.ttsVoice,
      })
      jobId = res.job_id
    }

    get()._updateItem(next.id, { jobId })
    trackJob(next.id, jobId, get, set)

  } catch (err) {
    get()._updateItem(next.id, {
      status: 'failed',
      message: err instanceof Error ? err.message : 'Lỗi khởi tạo',
    })
    setTimeout(() => processNext(get, set), 1500)
  }
}

function trackJob(
  itemId: string,
  jobId: string,
  get: () => QueueState,
  set: (partial: Partial<QueueState>) => void,
) {
  const source = createSSEConnection(jobId)

  source.onmessage = (event: MessageEvent) => {
    try {
      const data = JSON.parse(event.data as string)
      get()._updateItem(itemId, { progress: data.percent ?? 0, message: data.message ?? '' })

      if (data.status === 'completed' || data.status === 'error' || data.status === 'cancelled') {
        source.close()
        const finalStatus = data.status === 'completed' ? 'completed' : data.status === 'cancelled' ? 'cancelled' : 'failed'
        get()._updateItem(itemId, { status: finalStatus })

        if (data.status === 'completed') {
          const item = get().queue.find((i) => i.id === itemId)
          if (item?.type === 'course' && item.chapterId) {
            window.dispatchEvent(new CustomEvent('vidlearn:courseJobCompleted', {
              detail: { chapterId: item.chapterId, videoId: item.videoId, jobId },
            }))
          }
        }

        setTimeout(() => processNext(get, set), 1500)
      }
    } catch { /* ignore parse errors */ }
  }

  source.onerror = () => {
    source.close()
    get()._updateItem(itemId, { status: 'failed', message: 'Lỗi kết nối SSE' })
    setTimeout(() => processNext(get, set), 1500)
  }
}
