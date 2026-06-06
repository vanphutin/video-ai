import { useEffect } from 'react'
import { useJobStore } from '../stores/jobStore'
import { getJobStatus } from '../api/processing'

// Module-level map: one EventSource per jobId
const sseConnections = new Map<string, EventSource>()

export function useSSE(jobId: string | null): void {
  const updateProgress = useJobStore((state) => state.updateProgress)

  useEffect(() => {
    if (!jobId) return
    if (sseConnections.has(jobId)) return

    const source = new EventSource('/api/events/' + jobId)
    sseConnections.set(jobId, source)

    let fallbackTimer: ReturnType<typeof setTimeout> | null = null

    source.onmessage = (event: MessageEvent) => {
      try {
        const progress = JSON.parse(event.data as string)
        updateProgress(progress)

        if (
          progress.status === 'completed' ||
          progress.status === 'error' ||
          progress.status === 'cancelled'
        ) {
          if (fallbackTimer) clearTimeout(fallbackTimer)
          source.close()
          sseConnections.delete(jobId)
        }
      } catch {
        // ignore parse errors
      }
    }

    source.onerror = () => {
      if (fallbackTimer) clearTimeout(fallbackTimer)
      fallbackTimer = setTimeout(() => {
        getJobStatus(jobId)
          .then((progress) => {
            updateProgress(progress)
          })
          .catch(() => {
            // ignore fallback poll errors
          })
      }, 3000)
    }

    return () => {
      if (fallbackTimer) clearTimeout(fallbackTimer)
      source.close()
      sseConnections.delete(jobId)
    }
  }, [jobId, updateProgress])
}
