import { useEffect } from 'react'
import { useDriveStore } from '../stores/driveStore'
import { Spinner } from './ui/Spinner'
import { EmptyState } from './ui/EmptyState'
import type { DriveFileInfo } from '../types'

interface DriveFilePickerProps {
  isAuthenticated: boolean
  selectedVideoId: string | null
  selectedSrtId: string | null
  onSelectVideo: (id: string | null) => void
  onSelectSrt: (id: string | null) => void
  onAuthRequest: () => void
}

function isVideo(f: DriveFileInfo) {
  const m = f.mimeType; const t = f.shortcutDetails?.targetMimeType ?? ''
  const n = f.name.toLowerCase()
  return m.startsWith('video/') || t.startsWith('video/') || /\.(mp4|mkv|mov|avi|flv|wmv)$/.test(n)
}
function isSrt(f: DriveFileInfo) { return f.name.toLowerCase().endsWith('.srt') }
function isFolder(f: DriveFileInfo) { return f.mimeType === 'application/vnd.google-apps.folder' }

const rowStyle = (active: boolean) => ({
  background: active ? 'var(--accent-subtle)' : 'transparent',
  color: active ? 'var(--accent)' : 'var(--text-secondary)',
  border: active ? '1px solid var(--accent)33' : '1px solid transparent',
  borderRadius: '0.5rem', padding: '0.5rem 0.75rem', width: '100%',
  textAlign: 'left' as const, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem',
})

export function DriveFilePicker({ isAuthenticated, selectedVideoId, selectedSrtId, onSelectVideo, onSelectSrt, onAuthRequest }: DriveFilePickerProps) {
  const { files, breadcrumbs, loading, navigateTo, navigateBack } = useDriveStore()

  const folders = files.filter(isFolder)
  const videos = files.filter((f) => !isFolder(f) && isVideo(f))
  const srts = files.filter((f) => !isFolder(f) && isSrt(f))

  useEffect(() => {
    if (isAuthenticated && files.length === 0 && !loading) navigateTo('root', 'My Drive')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated])

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl py-14 text-center"
        style={{ background: 'var(--bg-surface)', border: '2px dashed var(--border)' }}>
        <div className="text-4xl mb-3">☁️</div>
        <p className="text-sm mb-4" style={{ color: 'var(--text-muted)' }}>Kết nối Google Drive để duyệt files</p>
        <button type="button" onClick={onAuthRequest}
          className="rounded-xl px-5 py-2 text-sm font-semibold text-white" style={{ background: 'var(--accent)' }}>
          Kết nối Google Drive
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Breadcrumb */}
      <nav className="flex flex-wrap items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
        {breadcrumbs.map((crumb, idx) => (
          <span key={crumb.id} className="flex items-center gap-1">
            {idx > 0 && <span>/</span>}
            <button type="button"
              onClick={() => { if (idx < breadcrumbs.length - 1) for (let i = 0; i < breadcrumbs.length - 1 - idx; i++) navigateBack() }}
              className="transition-colors"
              style={{ color: idx === breadcrumbs.length - 1 ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: idx === breadcrumbs.length - 1 ? 600 : 400 }}>
              {crumb.name}
            </button>
          </span>
        ))}
      </nav>

      {loading ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : files.length === 0 ? (
        <EmptyState message="Thư mục trống" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Videos */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Videos</p>
            <div className="rounded-xl space-y-1 p-2" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
              {folders.map((f) => (
                <button key={f.id} type="button" onDoubleClick={() => navigateTo(f.id, f.name)} onClick={() => navigateTo(f.id, f.name)}
                  style={rowStyle(false)}>
                  <span>📁</span><span className="truncate">{f.name}</span>
                </button>
              ))}
              {videos.map((f) => (
                <button key={f.id} type="button" onClick={() => onSelectVideo(selectedVideoId === f.id ? null : f.id)}
                  style={rowStyle(selectedVideoId === f.id)}>
                  <span>🎬</span><span className="truncate">{f.name}</span>
                </button>
              ))}
              {folders.length === 0 && videos.length === 0 && (
                <p className="px-3 py-3 text-xs text-center" style={{ color: 'var(--text-muted)' }}>Không có video</p>
              )}
            </div>
          </div>

          {/* SRTs */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Phụ đề (SRT)</p>
            <div className="rounded-xl space-y-1 p-2" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
              {srts.map((f) => (
                <button key={f.id} type="button" onClick={() => onSelectSrt(selectedSrtId === f.id ? null : f.id)}
                  style={rowStyle(selectedSrtId === f.id)}>
                  <span>📄</span><span className="truncate">{f.name}</span>
                </button>
              ))}
              {srts.length === 0 && (
                <p className="px-3 py-3 text-xs text-center" style={{ color: 'var(--text-muted)' }}>Không có SRT</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
