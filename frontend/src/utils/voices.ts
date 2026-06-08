import type { TTSEngine } from '../types'

export const DEFAULT_TTS_ENGINE: TTSEngine = 'azure'
export const DEFAULT_TTS_VOICE = 'vi-VN-NamMinhNeural'
export const ENGINE_ORDER: TTSEngine[] = ['azure', 'edge', 'openai']

export const ENGINE_LABELS: Record<TTSEngine, string> = {
  azure: 'Azure TTS (AI quality)',
  edge: 'Edge TTS (free)',
  openai: 'OpenAI TTS',
}

export const VOICE_LABELS: Record<string, string> = {
  'vi-VN-NamMinhNeural': 'Nam Minh (Vietnamese male)',
  'vi-VN-HoaiMyNeural': 'Hoai My (Vietnamese female)',
  'en-US-EmmaNeural': 'Emma (English female)',
  'en-US-BrianNeural': 'Brian (English male)',
  alloy: 'Alloy (neutral)',
  echo: 'Echo (deep)',
  fable: 'Fable (expressive)',
  onyx: 'Onyx (warm)',
  nova: 'Nova (bright)',
  shimmer: 'Shimmer (clear)',
}

const VIETNAMESE_VOICES = [
  { value: 'vi-VN-NamMinhNeural', label: VOICE_LABELS['vi-VN-NamMinhNeural'] },
  { value: 'vi-VN-HoaiMyNeural', label: VOICE_LABELS['vi-VN-HoaiMyNeural'] },
  { value: 'en-US-EmmaNeural', label: VOICE_LABELS['en-US-EmmaNeural'] },
  { value: 'en-US-BrianNeural', label: VOICE_LABELS['en-US-BrianNeural'] },
]

export const TTS_VOICES: Record<TTSEngine, { value: string; label: string }[]> = {
  azure: VIETNAMESE_VOICES,
  edge: VIETNAMESE_VOICES,
  openai: [
    { value: 'alloy', label: VOICE_LABELS.alloy },
    { value: 'echo', label: VOICE_LABELS.echo },
    { value: 'fable', label: VOICE_LABELS.fable },
    { value: 'onyx', label: VOICE_LABELS.onyx },
    { value: 'nova', label: VOICE_LABELS.nova },
    { value: 'shimmer', label: VOICE_LABELS.shimmer },
  ],
}

export function getEngineLabel(engine: string): string {
  return ENGINE_LABELS[engine as TTSEngine] ?? engine
}

export function getVoiceLabel(voice: string | null): string {
  if (!voice) return 'Default'
  return VOICE_LABELS[voice] ?? voice
}
