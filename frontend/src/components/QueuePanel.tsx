import { useState } from 'react'
import { useQueueStore } from '../stores/queueStore'
import { Modal } from './ui/Modal'
import { TTSVoiceSelector } from './TTSVoiceSelector'
import type { TTSEngine } from '../types'
import type { QueueItemStatus } from '../types/queue'

const STATUS_STYLE: Record<QueueItemStatus, { color: string; label: string }> = {
  pending:    { color: 'var(--text-muted)',    label: 'Chờ' },
  processing: { color: 'var(--accent)',        label: 'Đang xử lý' },
  completed:  { color: 'var(--green)',         label: 'Hoàn thành' },
  failed:     { color: 'var(--red)',           label: 'Lỗi' },
  cancelled:  { color: 'var(--text-muted)',    label: 'Đã hủy' },
}

export function QueuePanel() {
  const { queue, cancelItem, clearQueue } = useQueueStore()
  const [settingsOpen, setSettingsOpen] = useState(false)

  if (queue.length === 0) return null

  const pendingCount = queue.filter((i) => i.status === 'pending' || i.status === 'processing').length

  return (
    <div
      className="rounded-xl space-y-2 p-3"
      style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
          Hàng đợi {pendingCount > 0 && <span style={{ color: 'var(--accent)' }}>({pendingCount} đang chạy)</span>}
        </span>
        <div className="flex gap-2">
          <button type="button" onClick={() => setSettingsOpen(true)}
            className="text-xs px-2 py-1 rounded"
            style={{ color: 'var(--text-muted)', background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
            ⚙ Cài đặt
          </button>
          <button type="button" onClick={() => confirm('Xóa toàn bộ hàng đợi?') && clearQueue()}
            className="text-xs px-2 py-1 rounded"
            style={{ color: 'var(--red)', background: 'var(--red-subtle)', border: '1px solid var(--red)33' }}>
            Xóa tất cả
          </button>
        </div>
      </div>

      {/* Items */}
      {queue.map((item) => {
        const st = STATUS_STYLE[item.status]
        const isProcessing = item.status === 'processing'
        return (
          <div key={item.id} className="rounded-lg p-3 space-y-1.5"
            style={{
              background: 'var(--bg-elevated)',
              border: `1px solid ${isProcessing ? 'var(--accent)33' : 'var(--border-subtle)'}`,
            }}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium" style={{ color: 'var(--text-primary)' }} title={item.name}>{item.name}</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-[11px] font-semibold" style={{ color: st.color }}>{st.label}</span>
                  {item.audioOnly && <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>🎵 Audio</span>}
                  {isProcessing && <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>{item.progress}%</span>}
                </div>
              </div>
              <button type="button" onClick={() => cancelItem(item.id)}
                className="shrink-0 text-xs px-2 py-0.5 rounded"
                style={{ color: 'var(--text-muted)', background: 'transparent' }}>
                ✕
              </button>
            </div>

            {isProcessing && (
              <div className="h-1 w-full rounded-full overflow-hidden" style={{ background: 'var(--bg-base)' }}>
                <div className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${item.progress}%`, background: 'var(--accent)' }} />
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

  function handleSave() {
    saveQueueSettings({ audioOnly, ttsEngine: engine, ttsVoice: voice })
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="Cài đặt hàng đợi mặc định" size="md">
      <div className="space-y-4">
        <label className="flex items-center gap-3 cursor-pointer">
          <input type="checkbox" checked={audioOnly} onChange={(e) => setAudioOnly(e.target.checked)}
            className="h-4 w-4 rounded" style={{ accentColor: 'var(--accent)' }} />
          <span className="text-sm" style={{ color: 'var(--text-primary)' }}>Chỉ Audio (mặc định)</span>
        </label>
        <TTSVoiceSelector engine={engine} voice={voice} onEngineChange={setEngine} onVoiceChange={setVoice} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm"
            style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>
            Hủy
          </button>
          <button type="button" onClick={handleSave}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ background: 'var(--accent)' }}>
            Lưu
          </button>
        </div>
      </div>
    </Modal>
  )
}
