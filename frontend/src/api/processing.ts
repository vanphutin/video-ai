import { apiFetch } from './client'
import type {
  JobProgress,
  JobHistoryRow,
  ChangeVoiceRequest,
  KVStore,
} from '../types'

export function createSSEConnection(jobId: string): EventSource {
  return new EventSource('/api/events/' + jobId)
}

export async function getJobStatus(jobId: string): Promise<JobProgress> {
  return apiFetch<JobProgress>('/api/status/' + jobId)
}

export async function cancelJob(jobId: string): Promise<void> {
  return apiFetch<void>('/api/cancel/' + jobId, { method: 'POST' })
}

export async function downloadJob(jobId: string): Promise<Blob> {
  const response = await fetch('/api/download/' + jobId)
  if (!response.ok) {
    throw new Error(`Download failed: HTTP ${response.status}`)
  }
  return response.blob()
}

export async function getHistory(): Promise<JobHistoryRow[]> {
  return apiFetch<JobHistoryRow[]>('/api/history')
}

export async function deleteJob(jobId: string): Promise<void> {
  return apiFetch<void>('/api/jobs/' + jobId, { method: 'DELETE' })
}

export async function changeVoice(
  jobId: string,
  req: ChangeVoiceRequest,
): Promise<void> {
  return apiFetch<void>('/api/jobs/' + jobId + '/change-voice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  })
}

export async function getKV(): Promise<KVStore> {
  return apiFetch<KVStore>('/api/kv')
}

export async function setKV(key: string, value: string): Promise<void> {
  return apiFetch<void>('/api/kv/' + key, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value }),
  })
}

export async function deleteKV(key: string): Promise<void> {
  return apiFetch<void>('/api/kv/' + key, { method: 'DELETE' })
}
