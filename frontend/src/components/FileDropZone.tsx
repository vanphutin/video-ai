import { useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { formatFileSize } from '../utils/formatters'

interface FileDropZoneProps {
  accept: string[]
  label: string
  file: File | null
  onFile: (file: File) => void
  onClear: () => void
  disabled?: boolean
  maxSizeMB?: number
}

const MAX_VIDEO_SIZE_BYTES = 2 * 1024 * 1024 * 1024

function isAccepted(file: File, accept: string[]): boolean {
  return accept.some((p) => {
    if (p.startsWith('.')) return file.name.toLowerCase().endsWith(p.toLowerCase())
    if (p.endsWith('/*')) return file.type.startsWith(p.slice(0, -1))
    return file.type === p
  })
}

export function FileDropZone({ accept, label, file, onFile, onClear, disabled = false, maxSizeMB }: FileDropZoneProps) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  function handle(f: File) {
    if (disabled) return
    if (!isAccepted(f, accept)) {
      toast.error(`Unsupported file. Accepted: ${accept.join(', ')}`)
      return
    }
    const maxBytes = maxSizeMB ? maxSizeMB * 1024 * 1024 : MAX_VIDEO_SIZE_BYTES
    if (f.size > maxBytes) {
      toast.error(`File is too large. Maximum size is ${formatFileSize(maxBytes)}`)
      return
    }
    onFile(f)
  }

  const borderColor = dragging ? 'var(--accent)' : file ? 'var(--green)' : 'var(--border)'
  const bgColor = dragging ? 'var(--accent-subtle)' : 'var(--bg-surface)'

  return (
    <div
      className="relative rounded-xl border-2 border-dashed p-5"
      style={{
        borderColor,
        background: bgColor,
        cursor: disabled ? 'not-allowed' : file ? 'default' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        boxShadow: dragging ? 'var(--ring)' : 'none',
      }}
      onDragEnter={(e) => { if (disabled) return; e.preventDefault(); setDragging(true) }}
      onDragLeave={(e) => { e.preventDefault(); setDragging(false) }}
      onDragOver={(e) => { if (disabled) return; e.preventDefault() }}
      onDrop={(e) => {
        e.preventDefault(); setDragging(false)
        const f = e.dataTransfer.files[0]
        if (f) handle(f)
      }}
      onClick={() => !disabled && !file && inputRef.current?.click()}
      role="button"
      tabIndex={disabled ? -1 : 0}
      onKeyDown={(e) => { if (!disabled && !file && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); inputRef.current?.click() } }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept.join(',')}
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handle(f); e.target.value = '' }}
        disabled={disabled}
      />

      {dragging && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl" style={{ background: 'var(--accent-subtle)' }}>
          <p className="text-sm font-semibold" style={{ color: 'var(--accent)' }}>Drop file here</p>
        </div>
      )}

      {file ? (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{file.name}</p>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>{formatFileSize(file.size)}</p>
          </div>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onClear() }}
            className="shrink-0 rounded-full p-1.5"
            style={{ color: 'var(--text-muted)', background: 'var(--bg-elevated)' }}
            aria-label="Remove file"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      ) : (
        <div className="text-center">
          <div className="mb-2 text-3xl">+</div>
          <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{label}</p>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>Drag and drop, or click to browse</p>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>{accept.join(', ')}</p>
        </div>
      )}
    </div>
  )
}
