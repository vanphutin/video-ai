import { Modal } from './ui/Modal'

export interface ConfirmJobItem {
  icon: string
  label: string
  value: string
  highlight?: boolean
}

interface ConfirmJobModalProps {
  open: boolean
  items: ConfirmJobItem[]
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmJobModal({ open, items, onConfirm, onCancel }: ConfirmJobModalProps) {
  return (
    <Modal open={open} onClose={onCancel} title="Confirm settings" size="md" closeOnBackdrop>
      <div className="mb-5 space-y-2">
        {items.map((item, i) => (
          <div
            key={i}
            className="flex items-center gap-3 rounded-lg px-4 py-3"
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <i
              className={`${item.icon} w-5 text-center text-sm`}
              style={{ color: item.highlight ? 'var(--green)' : 'var(--accent)' }}
            />
            <div className="flex min-w-0 flex-col">
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{item.label}</span>
              <span className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }} title={item.value}>
                {item.value}
              </span>
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-4 py-2 text-sm"
          style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-lg px-5 py-2 text-sm font-semibold text-white"
          style={{ background: 'var(--accent)' }}
        >
          Start processing
        </button>
      </div>
    </Modal>
  )
}
