import type { JobStatus } from '../types'

interface ProgressCardProps {
  jobId: string
  percent: number
  message: string
  status: JobStatus
  audioOnly: boolean
  onCancel: () => void
  onDownload: () => void
  onLearn: () => void
  onChangeVoice: () => void
  onPreview?: () => void
}

const STATUS_LABEL: Record<JobStatus, string> = {
  pending: 'Queued',
  processing: 'Processing',
  completed: 'Completed',
  error: 'Error',
  cancelled: 'Cancelled',
}

const STATUS_COLOR: Record<JobStatus, string> = {
  pending: 'var(--yellow)',
  processing: 'var(--accent)',
  completed: 'var(--green)',
  error: 'var(--red)',
  cancelled: 'var(--text-muted)',
}

const BTN = 'rounded-lg border px-3 py-1.5 text-xs font-medium'

export function ProgressCard({ jobId, percent, message, status, audioOnly, onCancel, onDownload, onLearn, onChangeVoice, onPreview }: ProgressCardProps) {
  const isActive = status === 'pending' || status === 'processing'
  const isCompleted = status === 'completed'
  const isError = status === 'error'

  return (
    <div className="space-y-3 rounded-xl p-4 surface-panel">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Job ID</p>
          <p className="mt-0.5 truncate font-mono text-xs" style={{ color: 'var(--text-secondary)' }}>{jobId.slice(0, 16)}...</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ color: STATUS_COLOR[status], background: `${STATUS_COLOR[status]}1a` }}>
            {STATUS_LABEL[status]}
          </span>
          {audioOnly && (
            <span className="rounded-full px-2 py-0.5 text-xs" style={{ background: 'var(--blue-subtle)', color: 'var(--blue)' }}>
              Audio only
            </span>
          )}
        </div>
      </div>

      {!isError && status !== 'cancelled' && (
        <div>
          <div className="mb-1.5 flex justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span className="truncate pr-2">{message}</span>
            <span className="shrink-0 font-medium" style={{ color: 'var(--text-primary)' }}>{percent}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--bg-elevated)' }}>
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${percent}%`, background: STATUS_COLOR[status] }} />
          </div>
        </div>
      )}

      {isError && (
        <div className="rounded-lg p-3 text-sm" style={{ background: 'var(--red-subtle)', color: 'var(--red)' }}>
          {message}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {isActive && (
          <button type="button" onClick={onCancel} className={BTN} style={{ color: 'var(--red)', borderColor: 'var(--red)', background: 'var(--red-subtle)' }}>
            Cancel
          </button>
        )}
        {isCompleted && (
          <>
            <button type="button" onClick={onDownload} className={BTN} style={{ color: 'var(--green)', borderColor: 'var(--green)', background: 'var(--green-subtle)' }}>
              Download
            </button>
            <button type="button" onClick={onLearn} className={BTN} style={{ color: 'var(--accent)', borderColor: 'var(--accent)', background: 'var(--accent-subtle)' }}>
              Learn
            </button>
          </>
        )}
        {(isCompleted || isError) && (
          <button type="button" onClick={onChangeVoice} className={BTN} style={{ color: 'var(--text-secondary)', borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}>
            Change voice
          </button>
        )}
        {onPreview && status !== 'pending' && (
          <button type="button" onClick={onPreview} className={BTN} style={{ color: 'var(--text-secondary)', borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}>
            Translation preview
          </button>
        )}
      </div>
    </div>
  )
}
