import { apiFetch } from './client'
import type { TokenStatsResponse, KeysUpdateRequest } from '../types'

export async function getTokenStats(): Promise<TokenStatsResponse> {
  return apiFetch<TokenStatsResponse>('/api/token-manager/stats')
}

export async function updateApiKeys(keys: KeysUpdateRequest): Promise<void> {
  return apiFetch<void>('/api/token-manager/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(keys),
  })
}

export async function resetTokenStats(): Promise<void> {
  return apiFetch<void>('/api/token-manager/reset-stats', { method: 'POST' })
}
