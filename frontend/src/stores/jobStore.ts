import { create } from 'zustand'
import type { JobProgress, JobHistoryRow, ChangeVoiceRequest } from '../types'
import {
  cancelJob as apiCancelJob,
  downloadJob as apiDownloadJob,
  deleteJob as apiDeleteJob,
  changeVoice as apiChangeVoice,
  getHistory as apiGetHistory,
  createSSEConnection,
} from '../api/processing'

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
    set((state) => ({
      activeJobs: {
        ...state.activeJobs,
        [progress.job_id]: progress,
      },
    }))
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

  async downloadJob(jobId, _audioOnly) {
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
    set((state) => ({
      history: state.history.filter((row) => row.id !== jobId),
    }))
  },

  async changeVoice(jobId, req) {
    await apiChangeVoice(jobId, req)
  },

  async loadHistory() {
    const history = await apiGetHistory()
    set({ history, historyLoaded: true })
  },

  subscribeSSE(jobId) {
    const source = createSSEConnection(jobId)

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
        }
      } catch {
        // ignore parse errors
      }
    }

    source.onerror = () => {
      // Connection error — close source
      source.close()
    }

    return () => {
      source.close()
    }
  },
}))
