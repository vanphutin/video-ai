import type { TTSEngine } from '../types'

export const ENGINE_LABELS: Record<TTSEngine, string> = {
  edge: 'Edge TTS (Miễn phí & Ổn định)',
  azure: 'Azure TTS (Tính phí AI - Chất lượng cao)',
  openai: 'OpenAI TTS (Tính phí AI)',
}

export const VOICE_LABELS: Record<string, string> = {
  'vi-VN-HoaiMyNeural': 'Hoài My (Nữ Việt Nam)',
  'vi-VN-NamMinhNeural': 'Nam Minh (Nam Việt Nam)',
  'en-US-EmmaNeural': 'Emma (Nữ Tiếng Anh)',
  'en-US-BrianNeural': 'Brian (Nam Tiếng Anh)',
  alloy: 'Alloy (Trung tính)',
  echo: 'Echo (Trầm ấm)',
  fable: 'Fable (Mạnh mẽ)',
  onyx: 'Onyx (Ấm áp)',
  nova: 'Nova (Năng động)',
  shimmer: 'Shimmer (Trong trẻo)',
}

export const TTS_VOICES: Record<TTSEngine, { value: string; label: string }[]> = {
  edge: [
    { value: 'vi-VN-HoaiMyNeural', label: 'Hoài My (Nữ Việt Nam)' },
    { value: 'vi-VN-NamMinhNeural', label: 'Nam Minh (Nam Việt Nam)' },
    { value: 'en-US-EmmaNeural', label: 'Emma (Nữ Tiếng Anh)' },
    { value: 'en-US-BrianNeural', label: 'Brian (Nam Tiếng Anh)' },
  ],
  azure: [
    { value: 'vi-VN-HoaiMyNeural', label: 'Hoài My (Nữ Việt Nam)' },
    { value: 'vi-VN-NamMinhNeural', label: 'Nam Minh (Nam Việt Nam)' },
    { value: 'en-US-EmmaNeural', label: 'Emma (Nữ Tiếng Anh)' },
    { value: 'en-US-BrianNeural', label: 'Brian (Nam Tiếng Anh)' },
  ],
  openai: [
    { value: 'alloy', label: 'Alloy (Trung tính)' },
    { value: 'echo', label: 'Echo (Trầm ấm)' },
    { value: 'fable', label: 'Fable (Mạnh mẽ)' },
    { value: 'onyx', label: 'Onyx (Ấm áp)' },
    { value: 'nova', label: 'Nova (Năng động)' },
    { value: 'shimmer', label: 'Shimmer (Trong trẻo)' },
  ],
}

export function getEngineLabel(engine: string): string {
  return ENGINE_LABELS[engine as TTSEngine] ?? engine
}

export function getVoiceLabel(voice: string | null): string {
  if (!voice) return 'Mặc định'
  return VOICE_LABELS[voice] ?? voice
}
