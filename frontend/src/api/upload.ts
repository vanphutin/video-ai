import { apiFetch } from './client'
import type { ProcessResponse } from '../types'

export interface UploadParams {
  video?: File
  srt: File
  audioOnly: boolean
  ttsEngine: string
  ttsVoice: string | null
  bgVolume?: number
}

export async function uploadFiles(params: UploadParams): Promise<ProcessResponse> {
  const form = new FormData()
  if (params.video) {
    form.append('video', params.video)
  }
  form.append('srt', params.srt)
  form.append('audio_only', String(params.audioOnly))
  form.append('tts_engine', params.ttsEngine)
  if (params.ttsVoice) {
    form.append('tts_voice', params.ttsVoice)
  }
  if (params.bgVolume !== undefined) {
    form.append('bg_volume', String(params.bgVolume))
  }

  return apiFetch<ProcessResponse>('/api/upload', {
    method: 'POST',
    body: form,
  })
}
