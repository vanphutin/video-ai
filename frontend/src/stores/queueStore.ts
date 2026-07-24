import { create } from 'zustand'
import toast from 'react-hot-toast'
import type { QueueItem, QueueItemStatus, QueueSettings } from '../types/queue'
import type { TTSEngine } from '../types'
import { uploadFiles } from '../api/upload'
import { processDriveFiles } from '../api/drive'
import { cancelJob, createSSEConnection } from '../api/processing'
import { DEFAULT_TTS_ENGINE, DEFAULT_TTS_VOICE } from '../utils/voices'

const QUEUE_KEY = 'vidlearn_queue'
const SETTINGS_KEY = 'vidlearn_queue_settings'
const queueSSEConnections = new Map<string, EventSource>()
const cancelledQueueItems = new Set<string>()
const ACTIVE_QUEUE_STATUSES: QueueItemStatus[] = ['pending', 'processing']

function getQueueItemKey(item: Partial<QueueItem>): string | null {
  if (item.type === 'course') {
    return item.chapterId && item.videoId ? `course:${item.chapterId}:${item.videoId}` : null
  }
  if (item.type === 'drive') {
    return item.videoId || item.srtId ? `drive:${item.videoId ?? 'audio'}:${item.srtId ?? ''}` : null
  }
  if (item.type === 'upload') {
    const srtName = item.fileData?.srtFile?.name ?? item.name
    const videoName = item.fileData?.videoFile?.name ?? 'audio'
    return `upload:${videoName}:${srtName}`
  }
  return null
}

function loadFromStorage(): QueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY)
    if (!raw) return []
    const parsed: QueueItem[] = JSON.parse(raw)
    return parsed.map((item) => {
      if (item.type === 'upload' && (item.status === 'pending' || item.status === 'processing')) {
        return { ...item, status: 'failed' as QueueItemStatus, message: 'Lost local file after page reload' }
      }
      if (item.status === 'processing') {
        return { ...item, status: 'failed' as QueueItemStatus, message: 'Processing was interrupted by page reload' }
      }
      return item
    })
  } catch {
    return []
  }
}

function saveToStorage(queue: QueueItem[]) {
  try {
    const serializable = queue.map((item) => {
      const rest = { ...item }
      delete rest.fileData
      return rest
    })
    localStorage.setItem(QUEUE_KEY, JSON.stringify(serializable))
  } catch {
    /* ignore */
  }
}

function loadSettings(): QueueSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    return raw ? JSON.parse(raw) : { audioOnly: false, ttsEngine: DEFAULT_TTS_ENGINE, ttsVoice: DEFAULT_TTS_VOICE, bgVolume: 0.0 }
  } catch {
    return { audioOnly: false, ttsEngine: DEFAULT_TTS_ENGINE, ttsVoice: DEFAULT_TTS_VOICE, bgVolume: 0.0 }
  }
}

function saveSettings(settings: QueueSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    /* ignore */
  }
}

interface QueueState {
  queue: QueueItem[]
  isProcessing: boolean
  settings: QueueSettings

  addToQueue: (item: Omit<QueueItem, 'id' | 'status' | 'progress' | 'message' | 'jobId'>) => QueueItem
  cancelItem: (id: string) => Promise<void>
  clearQueue: () => Promise<void>
  getSettings: () => QueueSettings
  saveQueueSettings: (settings: QueueSettings) => void
  _updateItem: (id: string, patch: Partial<QueueItem>) => void
}

export const useQueueStore = create<QueueState>((set, get) => ({
  queue: loadFromStorage(),
  isProcessing: false,
  settings: loadSettings(),

  addToQueue(itemData) {
    const settings = get().settings
    const duplicateKey = getQueueItemKey(itemData)
    if (duplicateKey) {
      const duplicate = get().queue.find((item) => (
        ACTIVE_QUEUE_STATUSES.includes(item.status) &&
        getQueueItemKey(item) === duplicateKey
      ))
      if (duplicate) {
        toast.error('This video is already in the queue')
        return duplicate
      }
    }

    const id = 'q_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)

    const newItem: QueueItem = {
      id,
      status: 'pending',
      progress: 0,
      message: 'Waiting...',
      jobId: null,
      ...itemData,
      ttsEngine: itemData.ttsEngine ?? settings.ttsEngine,
      ttsVoice: itemData.ttsVoice ?? settings.ttsVoice,
      audioOnly: itemData.audioOnly ?? settings.audioOnly,
      bgVolume: itemData.bgVolume ?? settings.bgVolume ?? 0.0,
    }

    const queue = [...get().queue, newItem]
    set({ queue })
    saveToStorage(queue)
    notifyUpdate(queue)

    if (!get().isProcessing) {
      void processNext(get, set)
    }

    return newItem
  },

  async cancelItem(id) {
    const item = get().queue.find((queueItem) => queueItem.id === id)
    if (!item) return

    if (item.status === 'processing') {
      cancelledQueueItems.add(id)

      const source = queueSSEConnections.get(id)
      if (source) {
        source.close()
        queueSSEConnections.delete(id)
      }

      if (item.jobId) {
        try {
          await cancelJob(item.jobId)
        } catch {
          /* ignore */
        }
      }

      get()._updateItem(id, { status: 'cancelled', message: 'Cancelled' })
      window.setTimeout(() => void processNext(get, set), 0)
      return
    }

    const queue = get().queue.filter((queueItem) => queueItem.id !== id)
    set({ queue })
    saveToStorage(queue)
    notifyUpdate(queue)
  },

  async clearQueue() {
    const processing = get().queue.find((item) => item.status === 'processing')
    if (processing) await get().cancelItem(processing.id)
    const queue: QueueItem[] = []
    set({ queue, isProcessing: false })
    saveToStorage(queue)
    notifyUpdate(queue)
  },

  getSettings: () => get().settings,

  saveQueueSettings(settings) {
    set({ settings })
    saveSettings(settings)
  },

  _updateItem(id, patch) {
    const queue = get().queue.map((item) => item.id === id ? { ...item, ...patch } : item)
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
  const next = get().queue.find((item) => item.status === 'pending')
  if (!next) {
    set({ isProcessing: false })
    return
  }

  set({ isProcessing: true })
  get()._updateItem(next.id, { status: 'processing', progress: 0, message: 'Connecting...' })

  try {
    let jobId: string

    if (next.type === 'drive' || next.type === 'course') {
      const response = await processDriveFiles({
        video_id_or_url: next.audioOnly ? '' : (next.videoId ?? ''),
        srt_id_or_url: next.srtId ?? '',
        source_type: next.type === 'course' ? 'explorer' : (next.sourceType ?? 'explorer'),
        audio_only: next.audioOnly,
        tts_engine: next.ttsEngine as TTSEngine,
        tts_voice: next.ttsVoice,
        bg_volume: next.bgVolume,
      })
      jobId = response.job_id
    } else {
      if (!next.fileData?.srtFile) throw new Error('Missing SRT file')
      const response = await uploadFiles({
        video: next.fileData.videoFile ?? undefined,
        srt: next.fileData.srtFile,
        audioOnly: next.audioOnly,
        ttsEngine: next.ttsEngine,
        ttsVoice: next.ttsVoice,
        bgVolume: next.bgVolume,
      })
      jobId = response.job_id
    }

    if (cancelledQueueItems.has(next.id)) {
      try {
        await cancelJob(jobId)
      } catch {
        /* ignore */
      }
      cancelledQueueItems.delete(next.id)
      get()._updateItem(next.id, { jobId, status: 'cancelled', message: 'Cancelled' })
      window.setTimeout(() => void processNext(get, set), 0)
      return
    }

    get()._updateItem(next.id, { jobId })
    trackJob(next.id, jobId, get, set)
  } catch (err) {
    if (cancelledQueueItems.has(next.id)) {
      cancelledQueueItems.delete(next.id)
      get()._updateItem(next.id, { status: 'cancelled', message: 'Cancelled' })
    } else {
      get()._updateItem(next.id, {
        status: 'failed',
        message: err instanceof Error ? err.message : 'Start failed',
      })
    }
    window.setTimeout(() => void processNext(get, set), 1500)
  }
}

function trackJob(
  itemId: string,
  jobId: string,
  get: () => QueueState,
  set: (partial: Partial<QueueState>) => void,
) {
  const source = createSSEConnection(jobId)
  queueSSEConnections.set(itemId, source)

  source.onmessage = (event: MessageEvent) => {
    try {
      const item = get().queue.find((queueItem) => queueItem.id === itemId)
      if (!item || item.status === 'cancelled' || cancelledQueueItems.has(itemId)) {
        source.close()
        queueSSEConnections.delete(itemId)
        cancelledQueueItems.delete(itemId)
        return
      }

      const data = JSON.parse(event.data as string)
      get()._updateItem(itemId, { progress: data.percent ?? 0, message: data.message ?? '' })

      if (data.status === 'completed' || data.status === 'error' || data.status === 'cancelled') {
        source.close()
        queueSSEConnections.delete(itemId)
        cancelledQueueItems.delete(itemId)
        const finalStatus = data.status === 'completed' ? 'completed' : data.status === 'cancelled' ? 'cancelled' : 'failed'
        get()._updateItem(itemId, { status: finalStatus })

        if (data.status === 'completed') {
          const completedItem = get().queue.find((queueItem) => queueItem.id === itemId)
          if (completedItem?.type === 'course' && completedItem.chapterId) {
            window.dispatchEvent(new CustomEvent('vidlearn:courseJobCompleted', {
              detail: { chapterId: completedItem.chapterId, videoId: completedItem.videoId, jobId },
            }))
          }
        }

        window.setTimeout(() => void processNext(get, set), 1500)
      }
    } catch {
      /* ignore parse errors */
    }
  }

  source.onerror = () => {
    source.close()
    queueSSEConnections.delete(itemId)

    if (cancelledQueueItems.has(itemId)) {
      cancelledQueueItems.delete(itemId)
      get()._updateItem(itemId, { status: 'cancelled', message: 'Cancelled' })
    } else {
      get()._updateItem(itemId, { status: 'failed', message: 'SSE connection error' })
    }

    window.setTimeout(() => void processNext(get, set), 1500)
  }
}
