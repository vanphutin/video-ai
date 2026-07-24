import { useState } from 'react'
import { useQueueStore } from '../stores/queueStore'
import { Modal } from './ui/Modal'
import { TTSVoiceSelector } from './TTSVoiceSelector'
import type { TTSEngine } from '../types'
import type { QueueItemStatus } from '../types/queue'

const STATUS_STYLE: Record<QueueItemStatus, { color: string; label: string }> = {
  pending:    { color: 'var(--text-muted)', label: 'Queued' },
  processing: { color: 'var(--accent)', label: 'Processing' },
  completed:  { color: 'var(--green)', label: 'Completed' },
  failed:     { color: 'var(--red)', label: 'Failed' },
  cancelled:  { color: 'var(--text-muted)', label: 'Cancelled' },
}

export function QueuePanel() {
  const { queue, cancelItem, clearQueue } = useQueueStore()
  const [settingsOpen, setSettingsOpen] = useState(false)

  if (queue.length === 0) return null

  const pendingCount = queue.filter((i) => i.status === 'pending' || i.status === 'processing').length

  return (
    <div className="space-y-2 rounded-xl p-3 surface-panel">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
          Queue {pendingCount > 0 && <span style={{ color: 'var(--accent)' }}>({pendingCount} active)</span>}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="rounded px-2 py-1 text-xs"
            style={{ color: 'var(--text-muted)', background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}
          >
            Settings
          </button>
          <button
            type="button"
            onClick={() => window.confirm('Clear the entire queue?') && clearQueue()}
            className="rounded px-2 py-1 text-xs"
            style={{ color: 'var(--red)', background: 'var(--red-subtle)', border: '1px solid var(--red)33' }}
          >
            Clear all
          </button>
        </div>
      </div>

      {queue.map((item) => {
        const st = STATUS_STYLE[item.status]
        const isProcessing = item.status === 'processing'
        return (
          <div
            key={item.id}
            className="space-y-1.5 rounded-lg p-3"
            style={{
              background: 'var(--bg-elevated)',
              border: `1px solid ${isProcessing ? 'var(--accent)33' : 'var(--border-subtle)'}`,
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium" style={{ color: 'var(--text-primary)' }} title={item.name}>{item.name}</p>
                <div className="mt-0.5 flex items-center gap-2">
                  <span className="text-[11px] font-semibold" style={{ color: st.color }}>{st.label}</span>
                  {item.audioOnly && <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Audio</span>}
                  {isProcessing && <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>{item.progress}%</span>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => cancelItem(item.id)}
                className="shrink-0 rounded px-2 py-0.5 text-xs"
                style={{ color: 'var(--text-muted)', background: 'transparent' }}
                aria-label="Cancel queue item"
              >
                x
              </button>
            </div>

            {isProcessing && (
              <div className="h-1 w-full overflow-hidden rounded-full" style={{ background: 'var(--bg-base)' }}>
                <div className="h-full rounded-full transition-all duration-500" style={{ width: `${item.progress}%`, background: 'var(--accent)' }} />
              </div>
            )}
          </div>
        )
      })}

      <QueueSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  )
}

function QueueSettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, saveQueueSettings } = useQueueStore()
  const [audioOnly, setAudioOnly] = useState(settings.audioOnly)
  const [engine, setEngine] = useState<TTSEngine>(settings.ttsEngine)
  const [voice, setVoice] = useState<string | null>(settings.ttsVoice)
  const [bgVolume, setBgVolume] = useState<number>(settings.bgVolume ?? 0.0)

  function handleSave() {
    saveQueueSettings({ audioOnly, ttsEngine: engine, ttsVoice: voice, bgVolume })
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Default queue settings" size="md">
      <div className="space-y-4">
        <label className="flex cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={audioOnly}
            onChange={(e) => setAudioOnly(e.target.checked)}
            className="h-4 w-4 rounded"
            style={{ accentColor: 'var(--accent)' }}
          />
          <span className="text-sm" style={{ color: 'var(--text-primary)' }}>Audio only by default</span>
        </label>
        <TTSVoiceSelector engine={engine} voice={voice} onEngineChange={setEngine} onVoiceChange={setVoice} />
        {!audioOnly && (
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between items-center text-sm">
              <span className="font-medium" style={{ color: 'var(--text-primary)' }}>Default background volume</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ background: 'var(--bg-elevated)', color: 'var(--accent)' }}>
                {Math.round(bgVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={bgVolume}
              onChange={(e) => setBgVolume(parseFloat(e.target.value))}
              className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slider"
              style={{
                background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${bgVolume * 100}%, var(--bg-elevated) ${bgVolume * 100}%, var(--bg-elevated) 100%)`,
                outline: 'none',
              }}
            />
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm" style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>
            Cancel
          </button>
          <button type="button" onClick={handleSave} className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ background: 'var(--accent)' }}>
            Save
          </button>
        </div>
      </div>
    </Modal>
  )
}
