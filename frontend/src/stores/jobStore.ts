import { create } from 'zustand'
import type { JobProgress, JobHistoryRow, ChangeVoiceRequest } from '../types'
import {
  cancelJob as apiCancelJob,
  downloadJob as apiDownloadJob,
  deleteJob as apiDeleteJob,
  changeVoice as apiChangeVoice,
  getHistory as apiGetHistory,
  createSSEConnection,
  getKV,
  setKV,
} from '../api/processing'

const sseConnections = new Map<string, EventSource>()

async function removeJobFromCourseProgress(jobId: string) {
  try {
    const kv = await getKV()
    await Promise.all(Object.entries(kv)
      .filter(([key]) => key.startsWith('vidlearn_progress_'))
      .map(async ([key, raw]) => {
        try {
          const parsed = JSON.parse(raw) as {
            lessons?: Record<string, { job_id?: string }>
          }
          if (!parsed.lessons) return

          let changed = false
          const lessons = { ...parsed.lessons }
          for (const [lessonKey, progress] of Object.entries(lessons)) {
            if (progress?.job_id === jobId) {
              delete lessons[lessonKey]
              changed = true
            }
          }

          if (changed) {
            await setKV(key, JSON.stringify({ ...parsed, lessons }))
          }
        } catch {
          /* ignore malformed progress values */
        }
      }))
  } catch {
    /* ignore cleanup failures; delete job itself already succeeded */
  }
}

interface JobState {
  activeJobs: Record<string, JobProgress>
  history: JobHistoryRow[]
  historyLoaded: boolean

  startJob: (jobId: string) => void
  updateProgress: (progress: JobProgress) => void
  cancelJob: (jobId: string) => Promise<void>
  downloadJob: (jobId: string, audioOnly: boolean) => void
  deleteJob: (jobId: string) => Promise<void>
  changeVoice: (jobId: string, req: ChangeVoiceRequest) => Promise<void>
  loadHistory: () => Promise<void>
  subscribeSSE: (jobId: string) => () => void
}

export const useJobStore = create<JobState>((set, get) => ({
  activeJobs: {},
  history: [],
  historyLoaded: false,

  startJob(jobId) {
    set((state) => ({
      activeJobs: {
        ...state.activeJobs,
        [jobId]: {
          job_id: jobId,
          percent: 0,
          message: 'Pending...',
          status: 'pending',
        },
      },
    }))
  },

  updateProgress(progress) {
    set((state) => {
      const existing = state.activeJobs[progress.job_id]
      const logs = progress.logs && progress.logs.length > 0 ? progress.logs : (existing?.logs ?? [])
      const updatedJob: JobProgress = {
        ...existing,
        ...progress,
        logs,
      }
      return {
        activeJobs: {
          ...state.activeJobs,
          [progress.job_id]: updatedJob,
        },
        history: state.history.map((row) => row.id === progress.job_id
          ? {
              ...row,
              status: progress.status,
              progress: progress.percent,
              message: progress.message,
            }
          : row,
        ),
      }
    })
  },

  async cancelJob(jobId) {
    await apiCancelJob(jobId)
    set((state) => ({
      activeJobs: {
        ...state.activeJobs,
        [jobId]: {
          ...state.activeJobs[jobId],
          status: 'cancelled',
        },
      },
    }))
  },

  async downloadJob(jobId) {
    const blob = await apiDownloadJob(jobId)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `job_${jobId}`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  },

  async deleteJob(jobId) {
    await apiDeleteJob(jobId)
    await removeJobFromCourseProgress(jobId)
    set((state) => ({
      activeJobs: Object.fromEntries(Object.entries(state.activeJobs).filter(([id]) => id !== jobId)),
      history: state.history.filter((row) => row.id !== jobId),
    }))
  },

  async changeVoice(jobId, req) {
    await apiChangeVoice(jobId, req)
    set((state) => ({
      activeJobs: {
        ...state.activeJobs,
        [jobId]: {
          job_id: jobId,
          percent: 0,
          message: 'Changing voice...',
          status: 'pending',
          audio_only: state.activeJobs[jobId]?.audio_only,
        },
      },
      history: state.history.map((row) => row.id === jobId
        ? {
            ...row,
            status: 'pending',
            progress: 0,
            message: 'Changing voice...',
            tts_engine: req.tts_engine,
            tts_voice: req.tts_voice,
          }
        : row),
    }))
  },

  async loadHistory() {
    const history = await apiGetHistory()
    set({ history, historyLoaded: true })

    history.forEach((row) => {
      if (row.status === 'pending' || row.status === 'processing') {
        set((state) => ({
          activeJobs: {
            ...state.activeJobs,
            [row.id]: {
              job_id: row.id,
              percent: row.progress ?? 0,
              message: row.message || 'Processing...',
              status: row.status,
              audio_only: row.audio_only,
            },
          },
        }))
        get().subscribeSSE(row.id)
      }
    })
  },

  subscribeSSE(jobId) {
    const existing = sseConnections.get(jobId)
    if (existing) {
      return () => {
        existing.close()
        sseConnections.delete(jobId)
      }
    }

    const source = createSSEConnection(jobId)
    sseConnections.set(jobId, source)

    source.onmessage = (event: MessageEvent) => {
      try {
        const progress: JobProgress = JSON.parse(event.data as string)
        get().updateProgress(progress)
        if (
          progress.status === 'completed' ||
          progress.status === 'error' ||
          progress.status === 'cancelled'
        ) {
          source.close()
          sseConnections.delete(jobId)
        }
      } catch {
        // ignore parse errors
      }
    }

    source.onerror = () => {
      // Close the source on connection errors.
      source.close()
      sseConnections.delete(jobId)
    }

    return () => {
      source.close()
      sseConnections.delete(jobId)
    }
  },
}))
