import { useState } from 'react'
import { TTSVoiceSelector } from './TTSVoiceSelector'
import { EmptyState } from './ui/EmptyState'
import { Modal } from './ui/Modal'
import { useDebounce } from '../hooks/useDebounce'
import type { JobHistoryRow, JobStatus, TTSEngine } from '../types'
import { DEFAULT_TTS_ENGINE, DEFAULT_TTS_VOICE, getEngineLabel, getVoiceLabel } from '../utils/voices'

interface JobHistoryTableProps {
  rows: JobHistoryRow[]
  onDownload: (jobId: string) => void
  onLearn: (jobId: string) => void
  onChangeVoice: (jobId: string, engine: string, voice: string | null) => void
  onDelete: (jobId: string) => void
}

const STATUS_OPTIONS: { value: 'all' | JobStatus; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Queued' },
  { value: 'processing', label: 'Processing' },
  { value: 'completed', label: 'Completed' },
  { value: 'error', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' },
]

const STATUS_STYLE: Record<JobStatus, { color: string; bg: string }> = {
  pending: { color: 'var(--yellow)', bg: 'var(--yellow-subtle)' },
  processing: { color: 'var(--blue)', bg: 'var(--blue-subtle)' },
  completed: { color: 'var(--green)', bg: 'var(--green-subtle)' },
  error: { color: 'var(--red)', bg: 'var(--red-subtle)' },
  cancelled: { color: 'var(--text-muted)', bg: 'var(--bg-elevated)' },
}

const STATUS_LABEL: Record<JobStatus, string> = {
  pending: 'Queued',
  processing: 'Processing',
  completed: 'Completed',
  error: 'Failed',
  cancelled: 'Cancelled',
}

const inputStyle = {
  background: 'var(--bg-elevated)',
  border: '1px solid var(--border)',
  borderRadius: '0.5rem',
  color: 'var(--text-primary)',
  padding: '0.5rem 0.75rem',
  fontSize: '0.875rem',
}

const actionButton = (color: string) => ({
  background: `${color}1a`,
  color,
  border: `1px solid ${color}33`,
  borderRadius: '0.375rem',
  padding: '0.25rem 0.625rem',
  fontSize: '0.75rem',
  fontWeight: 500,
  cursor: 'pointer',
})

export function JobHistoryTable({ rows, onDownload, onLearn, onChangeVoice, onDelete }: JobHistoryTableProps) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | JobStatus>('all')
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [changeVoiceJobId, setChangeVoiceJobId] = useState<string | null>(null)
  const [changeVoiceEngine, setChangeVoiceEngine] = useState<TTSEngine>(DEFAULT_TTS_ENGINE)
  const [changeVoiceVoice, setChangeVoiceVoice] = useState<string | null>(DEFAULT_TTS_VOICE)

  const query = useDebounce(search, 300)

  const filtered = rows
    .slice()
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .filter((row) => statusFilter === 'all' || row.status === statusFilter)
    .filter((row) => !query || row.name.toLowerCase().includes(query.toLowerCase()))

  function openChangeVoice(row: JobHistoryRow) {
    setChangeVoiceJobId(row.id)
    setChangeVoiceEngine((row.tts_engine as TTSEngine) || DEFAULT_TTS_ENGINE)
    setChangeVoiceVoice(row.tts_voice || DEFAULT_TTS_VOICE)
  }

  if (rows.length === 0) {
    return <EmptyState message="No projects yet. Upload a file to get started." />
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="search"
          placeholder="Search by name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1"
          style={inputStyle}
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | JobStatus)}
          style={inputStyle}
        >
          {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState message="No projects match the current filters." />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-xl sm:block" style={{ border: '1px solid var(--border)' }}>
            <table className="min-w-full">
              <thead style={{ background: 'var(--bg-elevated)' }}>
                <tr>
                  {['Name', 'Status', 'Date', 'Voice', 'Actions'].map((heading, index) => (
                    <th
                      key={heading}
                      className={`px-4 py-3 text-xs font-semibold uppercase tracking-wide ${index === 4 ? 'text-right' : 'text-left'}`}
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody style={{ background: 'var(--bg-surface)' }}>
                {filtered.map((row) => (
                  <tr key={row.id} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <td className="px-4 py-3 text-sm" style={{ color: 'var(--text-primary)' }}>{row.name || row.id.slice(0, 10)}</td>
                    <td className="px-4 py-3">
                      <span
                        className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{ color: STATUS_STYLE[row.status].color, background: STATUS_STYLE[row.status].bg }}
                      >
                        {STATUS_LABEL[row.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>{new Date(row.date).toLocaleString('en-US')}</td>
                    <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                      <div>{getEngineLabel(row.tts_engine || DEFAULT_TTS_ENGINE)}</div>
                      <div className="font-mono">{getVoiceLabel(row.tts_voice)}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        {row.status === 'completed' && (
                          <>
                            <button type="button" onClick={() => onDownload(row.id)} style={actionButton('var(--green)')}>Download</button>
                            <button type="button" onClick={() => onLearn(row.id)} style={actionButton('var(--accent)')}>Learn</button>
                          </>
                        )}
                        <button type="button" onClick={() => openChangeVoice(row)} style={actionButton('var(--text-secondary)')}>Change voice</button>
                        <button type="button" onClick={() => setDeleteId(row.id)} style={actionButton('var(--red)')}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 sm:hidden">
            {filtered.map((row) => (
              <div key={row.id} className="rounded-xl p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
                <div className="mb-2 flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{row.name || row.id.slice(0, 10)}</p>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>{new Date(row.date).toLocaleString('en-US')}</p>
                  </div>
                  <span
                    className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold"
                    style={{ color: STATUS_STYLE[row.status].color, background: STATUS_STYLE[row.status].bg }}
                  >
                    {STATUS_LABEL[row.status]}
                  </span>
                </div>
                <p className="mb-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                  {getEngineLabel(row.tts_engine || DEFAULT_TTS_ENGINE)} / {getVoiceLabel(row.tts_voice)}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {row.status === 'completed' && (
                    <>
                      <button type="button" onClick={() => onDownload(row.id)} style={actionButton('var(--green)')}>Download</button>
                      <button type="button" onClick={() => onLearn(row.id)} style={actionButton('var(--accent)')}>Learn</button>
                    </>
                  )}
                  <button type="button" onClick={() => openChangeVoice(row)} style={actionButton('var(--text-secondary)')}>Change voice</button>
                  <button type="button" onClick={() => setDeleteId(row.id)} style={actionButton('var(--red)')}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <Modal open={!!deleteId} onClose={() => setDeleteId(null)} title="Delete project" size="sm">
        <p className="mb-4 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Delete this project? This action cannot be undone.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteId(null)}
            className="rounded-lg px-4 py-2 text-sm"
            style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (deleteId) {
                onDelete(deleteId)
                setDeleteId(null)
              }
            }}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
            style={{ background: 'var(--red)' }}
          >
            Delete
          </button>
        </div>
      </Modal>

      <Modal open={!!changeVoiceJobId} onClose={() => setChangeVoiceJobId(null)} title="Change voice" size="md">
        <div className="space-y-4">
          <TTSVoiceSelector
            engine={changeVoiceEngine}
            voice={changeVoiceVoice}
            onEngineChange={setChangeVoiceEngine}
            onVoiceChange={setChangeVoiceVoice}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setChangeVoiceJobId(null)}
              className="rounded-lg px-4 py-2 text-sm"
              style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (changeVoiceJobId) {
                  onChangeVoice(changeVoiceJobId, changeVoiceEngine, changeVoiceVoice)
                  setChangeVoiceJobId(null)
                }
              }}
              className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
              style={{ background: 'var(--accent)' }}
            >
              Apply
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
