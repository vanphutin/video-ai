import { useState } from 'react'
import { Modal } from './ui/Modal'
import { EmptyState } from './ui/EmptyState'
import { TTSVoiceSelector } from './TTSVoiceSelector'
import { useDebounce } from '../hooks/useDebounce'
import type { JobHistoryRow, JobStatus, TTSEngine } from '../types'

interface JobHistoryTableProps {
  rows: JobHistoryRow[]
  onDownload: (jobId: string) => void
  onLearn: (jobId: string) => void
  onChangeVoice: (jobId: string, engine: string, voice: string | null) => void
  onDelete: (jobId: string) => void
}

const STATUS_OPTS: { value: 'all' | JobStatus; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'pending', label: 'Chờ' },
  { value: 'processing', label: 'Đang xử lý' },
  { value: 'completed', label: 'Hoàn thành' },
  { value: 'error', label: 'Lỗi' },
  { value: 'cancelled', label: 'Đã hủy' },
]

const STATUS_STYLE: Record<JobStatus, { color: string; bg: string }> = {
  pending:    { color: 'var(--yellow)', bg: 'var(--yellow-subtle)' },
  processing: { color: 'var(--blue)',   bg: 'var(--blue-subtle)' },
  completed:  { color: 'var(--green)',  bg: 'var(--green-subtle)' },
  error:      { color: 'var(--red)',    bg: 'var(--red-subtle)' },
  cancelled:  { color: 'var(--text-muted)', bg: 'var(--bg-elevated)' },
}

const STATUS_LABEL: Record<JobStatus, string> = {
  pending: 'Chờ', processing: 'Xử lý', completed: 'Hoàn thành', error: 'Lỗi', cancelled: 'Đã hủy',
}

const inp = { background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '0.5rem', color: 'var(--text-primary)', padding: '0.5rem 0.75rem', fontSize: '0.875rem' }
const btn = (col: string) => ({ background: `${col}1a`, color: col, border: `1px solid ${col}33`, borderRadius: '0.375rem', padding: '0.25rem 0.625rem', fontSize: '0.75rem', fontWeight: 500, cursor: 'pointer' })

export function JobHistoryTable({ rows, onDownload, onLearn, onChangeVoice, onDelete }: JobHistoryTableProps) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | JobStatus>('all')
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [cvJobId, setCvJobId] = useState<string | null>(null)
  const [cvEngine, setCvEngine] = useState<TTSEngine>('edge')
  const [cvVoice, setCvVoice] = useState<string | null>(null)

  const q = useDebounce(search, 300)

  const filtered = rows
    .slice()
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .filter((r) => statusFilter === 'all' || r.status === statusFilter)
    .filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()))

  function openCV(row: JobHistoryRow) {
    setCvJobId(row.id); setCvEngine((row.tts_engine as TTSEngine) || 'edge'); setCvVoice(row.tts_voice)
  }

  if (rows.length === 0) return <EmptyState message="Chưa có dự án nào. Tải lên file để bắt đầu." />

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input type="search" placeholder="Tìm theo tên..." value={search} onChange={(e) => setSearch(e.target.value)}
          className="flex-1" style={inp} />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | JobStatus)}
          style={inp}>
          {STATUS_OPTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState message="Không có dự án nào khớp bộ lọc." />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden rounded-xl overflow-hidden sm:block" style={{ border: '1px solid var(--border)' }}>
            <table className="min-w-full">
              <thead style={{ background: 'var(--bg-elevated)' }}>
                <tr>
                  {['Tên', 'Trạng thái', 'Ngày', 'Engine', 'Thao tác'].map((h, i) => (
                    <th key={h} className={`px-4 py-3 text-xs font-semibold uppercase tracking-wide ${i === 4 ? 'text-right' : 'text-left'}`}
                      style={{ color: 'var(--text-muted)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody style={{ background: 'var(--bg-surface)' }}>
                {filtered.map((row) => (
                  <tr key={row.id} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <td className="px-4 py-3 text-sm" style={{ color: 'var(--text-primary)' }}>{row.name || row.id.slice(0, 10)}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{ color: STATUS_STYLE[row.status].color, background: STATUS_STYLE[row.status].bg }}>
                        {STATUS_LABEL[row.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>{new Date(row.date).toLocaleString('vi-VN')}</td>
                    <td className="px-4 py-3 text-xs font-mono" style={{ color: 'var(--text-muted)' }}>{row.tts_engine}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        {row.status === 'completed' && <>
                          <button type="button" onClick={() => onDownload(row.id)} style={btn('var(--green)')}>Tải về</button>
                          <button type="button" onClick={() => onLearn(row.id)} style={btn('var(--accent)')}>Học</button>
                        </>}
                        <button type="button" onClick={() => openCV(row)} style={btn('var(--text-secondary)')}>Đổi giọng</button>
                        <button type="button" onClick={() => setDeleteId(row.id)} style={btn('var(--red)')}>Xóa</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 sm:hidden">
            {filtered.map((row) => (
              <div key={row.id} className="rounded-xl p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
                <div className="flex items-start justify-between mb-2">
                  <div>
                    <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{row.name || row.id.slice(0, 10)}</p>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{new Date(row.date).toLocaleString('vi-VN')}</p>
                  </div>
                  <span className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    style={{ color: STATUS_STYLE[row.status].color, background: STATUS_STYLE[row.status].bg }}>
                    {STATUS_LABEL[row.status]}
                  </span>
                </div>
                <p className="text-xs mb-3 font-mono" style={{ color: 'var(--text-muted)' }}>{row.tts_engine}{row.tts_voice ? ` / ${row.tts_voice}` : ''}</p>
                <div className="flex flex-wrap gap-1.5">
                  {row.status === 'completed' && <>
                    <button type="button" onClick={() => onDownload(row.id)} style={btn('var(--green)')}>Tải về</button>
                    <button type="button" onClick={() => onLearn(row.id)} style={btn('var(--accent)')}>Học</button>
                  </>}
                  <button type="button" onClick={() => openCV(row)} style={btn('var(--text-secondary)')}>Đổi giọng</button>
                  <button type="button" onClick={() => setDeleteId(row.id)} style={btn('var(--red)')}>Xóa</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Delete modal */}
      <Modal open={!!deleteId} onClose={() => setDeleteId(null)} title="Xóa dự án" size="sm">
        <p className="text-sm mb-4" style={{ color: 'var(--text-secondary)' }}>Bạn có chắc muốn xóa dự án này? Hành động này không thể hoàn tác.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setDeleteId(null)}
            className="rounded-lg px-4 py-2 text-sm" style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>Hủy</button>
          <button type="button" onClick={() => { if (deleteId) { onDelete(deleteId); setDeleteId(null) } }}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ background: 'var(--red)' }}>Xóa</button>
        </div>
      </Modal>

      {/* Change voice modal */}
      <Modal open={!!cvJobId} onClose={() => setCvJobId(null)} title="Đổi giọng đọc" size="md">
        <div className="space-y-4">
          <TTSVoiceSelector engine={cvEngine} voice={cvVoice} onEngineChange={setCvEngine} onVoiceChange={setCvVoice} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCvJobId(null)}
              className="rounded-lg px-4 py-2 text-sm" style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>Hủy</button>
            <button type="button" onClick={() => { if (cvJobId) { onChangeVoice(cvJobId, cvEngine, cvVoice); setCvJobId(null) } }}
              className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ background: 'var(--accent)' }}>Áp dụng</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
