import { useState, useEffect, useRef } from 'react'
import toast from 'react-hot-toast'
import type { JobStatus } from '../types'

interface ProgressCardProps {
  jobId: string
  percent: number
  message: string
  status: JobStatus
  audioOnly: boolean
  logs?: string[]
  onCancel: () => void
  onDownload: () => void
  onLearn: () => void
  onChangeVoice?: () => void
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

const BTN = 'rounded-lg border px-3 py-1.5 text-xs font-medium transition-all'

export function ProgressCard({
  jobId,
  percent,
  message,
  status,
  audioOnly,
  logs,
  onCancel,
  onDownload,
  onLearn,
  onChangeVoice,
  onPreview,
}: ProgressCardProps) {
  const isActive = status === 'pending' || status === 'processing'
  const isCompleted = status === 'completed'
  const isError = status === 'error'

  const [showLogs, setShowLogs] = useState(true)
  const logContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight
    }
  }, [logs])

  const copyLogs = () => {
    if (!logs || logs.length === 0) return
    navigator.clipboard.writeText(logs.join('\n'))
    toast.success('Đã sao chép nhật ký tiến trình!')
  }

  return (
    <div className="space-y-3 rounded-xl p-4 surface-panel">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Job ID
          </p>
          <p className="mt-0.5 truncate font-mono text-xs" style={{ color: 'var(--text-secondary)' }}>
            {jobId.slice(0, 16)}...
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
            style={{ color: STATUS_COLOR[status], background: `${STATUS_COLOR[status]}1a` }}
          >
            {STATUS_LABEL[status]}
          </span>
          {audioOnly && (
            <span
              className="rounded-full px-2 py-0.5 text-xs"
              style={{ background: 'var(--blue-subtle)', color: 'var(--blue)' }}
            >
              Audio only
            </span>
          )}
        </div>
      </div>

      {!isError && status !== 'cancelled' && (
        <div>
          <div className="mb-1.5 flex justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span className="truncate pr-2">{message}</span>
            <span className="shrink-0 font-medium" style={{ color: 'var(--text-primary)' }}>
              {percent}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--bg-elevated)' }}>
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${percent}%`, background: STATUS_COLOR[status] }}
            />
          </div>
        </div>
      )}

      {isError && (
        <div className="rounded-lg p-3 text-sm" style={{ background: 'var(--red-subtle)', color: 'var(--red)' }}>
          {message}
        </div>
      )}

      {/* Terminal Log Console */}
      <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[#0d1117]">
        <div className="flex items-center justify-between border-b border-[#21262d] bg-[#161b22] px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2 font-mono text-slate-300">
            <span
              className={`h-2 w-2 rounded-full ${
                isActive ? 'bg-emerald-400 animate-pulse' : isError ? 'bg-rose-500' : 'bg-slate-500'
              }`}
            ></span>
            <span className="font-semibold">Process Logs</span>
            {logs && logs.length > 0 && (
              <span className="rounded bg-[#21262d] px-1.5 py-0.5 text-[10px] text-slate-400">
                {logs.length} dòng
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {logs && logs.length > 0 && (
              <button
                type="button"
                onClick={copyLogs}
                className="text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
                title="Sao chép log"
              >
                Copy
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLogs(!showLogs)}
              className="text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
            >
              {showLogs ? 'Thu gọn ▲' : 'Mở rộng ▼'}
            </button>
          </div>
        </div>

        {showLogs && (
          <div
            ref={logContainerRef}
            className="max-h-48 overflow-y-auto p-3 font-mono text-[11px] leading-relaxed text-slate-300"
            style={{ scrollbarWidth: 'thin' }}
          >
            {!logs || logs.length === 0 ? (
              <div className="text-slate-500 italic">[{new Date().toLocaleTimeString()}] Đang khởi tạo nhật ký tiến trình...</div>
            ) : (
              logs.map((log, idx) => {
                let colorClass = 'text-slate-300'
                if (log.includes('[ERROR]')) colorClass = 'text-red-400'
                else if (log.includes('[COMPLETED]')) colorClass = 'text-emerald-400 font-semibold'
                else if (log.includes('[PENDING]')) colorClass = 'text-amber-300'

                return (
                  <div key={idx} className={`whitespace-pre-wrap break-all ${colorClass}`}>
                    {log}
                  </div>
                )
              })
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        {isActive && (
          <button
            type="button"
            onClick={onCancel}
            className={BTN}
            style={{ color: 'var(--red)', borderColor: 'var(--red)', background: 'var(--red-subtle)' }}
          >
            Cancel
          </button>
        )}
        {isCompleted && (
          <>
            <button
              type="button"
              onClick={onDownload}
              className={BTN}
              style={{ color: 'var(--green)', borderColor: 'var(--green)', background: 'var(--green-subtle)' }}
            >
              Download
            </button>
            <button
              type="button"
              onClick={onLearn}
              className={BTN}
              style={{ color: 'var(--accent)', borderColor: 'var(--accent)', background: 'var(--accent-subtle)' }}
            >
              Learn
            </button>
          </>
        )}
        {onChangeVoice && (isCompleted || isError) && (
          <button
            type="button"
            onClick={onChangeVoice}
            className={BTN}
            style={{ color: 'var(--text-secondary)', borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}
          >
            Change voice
          </button>
        )}
        {onPreview && status !== 'pending' && (
          <button
            type="button"
            onClick={onPreview}
            className={BTN}
            style={{ color: 'var(--text-secondary)', borderColor: 'var(--border)', background: 'var(--bg-elevated)' }}
          >
            Translation preview
          </button>
        )}
      </div>
    </div>
  )
}
