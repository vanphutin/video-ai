import type { TTSEngine } from '../types'
import { TTS_VOICES, ENGINE_LABELS } from '../utils/voices'

interface TTSVoiceSelectorProps {
  engine: TTSEngine
  voice: string | null
  onEngineChange: (engine: TTSEngine) => void
  onVoiceChange: (voice: string | null) => void
  disabled?: boolean
}

const ENGINE_OPTIONS: TTSEngine[] = ['edge', 'openai', 'azure']

export function TTSVoiceSelector({
  engine,
  voice,
  onEngineChange,
  onVoiceChange,
  disabled = false,
}: TTSVoiceSelectorProps) {
  const voices = TTS_VOICES[engine]

  function handleEngineChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const newEngine = e.target.value as TTSEngine
    onEngineChange(newEngine)
    const newVoices = TTS_VOICES[newEngine]
    onVoiceChange(newVoices.length > 0 ? newVoices[0].value : null)
  }

  const selectCls = [
    'block w-full rounded-md px-3 py-2 text-sm transition-colors',
    'border focus:outline-none focus:ring-1',
    disabled ? 'cursor-not-allowed opacity-50' : '',
  ].join(' ')

  const selectStyle = {
    background: 'var(--bg-elevated)',
    borderColor: 'var(--border)',
    color: 'var(--text-primary)',
  }

  return (
    <div className="flex gap-3">
      <div className="flex-1">
        <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          TTS Engine
        </label>
        <select
          value={engine}
          onChange={handleEngineChange}
          disabled={disabled}
          className={selectCls}
          style={selectStyle}
        >
          {ENGINE_OPTIONS.map((eng) => (
            <option key={eng} value={eng}>{ENGINE_LABELS[eng]}</option>
          ))}
        </select>
      </div>

      <div className="flex-1">
        <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Giọng đọc
        </label>
        <select
          value={voice ?? ''}
          onChange={(e) => onVoiceChange(e.target.value || null)}
          disabled={disabled}
          className={selectCls}
          style={selectStyle}
        >
          <option value="">Chọn giọng...</option>
          {voices.map((v) => (
            <option key={v.value} value={v.value}>{v.label}</option>
          ))}
        </select>
      </div>
    </div>
  )
}
