import { apiFetch } from './client'
import type { ProcessResponse, TTSEngine } from '../types'

export interface YouTubeProcessParams {
  url: string
  audioOnly: boolean
  onlineMode: boolean
  ttsEngine: TTSEngine
  ttsVoice: string | null
  bgVolume: number
}

export function processYouTube(params: YouTubeProcessParams): Promise<ProcessResponse> {
  return apiFetch<ProcessResponse>('/api/youtube/process', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: params.url,
      audio_only: params.audioOnly,
      online_mode: params.onlineMode,
      tts_engine: params.ttsEngine,
      tts_voice: params.ttsVoice,
      bg_volume: params.bgVolume,
    }),
  })
}
