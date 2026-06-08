import { useState } from 'react'
import { useLearnStore } from '../../stores/learnStore'
import { Spinner } from '../ui/Spinner'

interface SummaryTabProps { jobId: string }

export function SummaryTab({ jobId }: SummaryTabProps) {
  const { content, loading } = useLearnStore()
  const data = content[jobId]
  const [openCat, setOpenCat] = useState<string | null>(null)

  if (loading[jobId]) return <div className="flex justify-center py-10"><Spinner /></div>
  if (!data) return <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No content yet.</p>

  const S = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1.25rem', boxShadow: 'var(--shadow-soft)' }

  return (
    <div className="space-y-5">
      <div style={S}>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Summary</h3>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-primary)' }}>{data.summary}</p>
      </div>

      {data.review_points.length > 0 && (
        <div style={S}>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Review points</h3>
          <ul className="space-y-1.5">
            {data.review_points.map((p, i) => (
              <li key={i} className="flex items-start gap-2 text-sm" style={{ color: 'var(--text-primary)' }}>
                <span style={{ color: 'var(--accent)' }}>-</span>{p}
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.highlights.length > 0 && (
        <div style={S}>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Highlights</h3>
          <ul className="space-y-1.5">
            {data.highlights.map((h, i) => (
              <li key={i} className="flex items-start gap-2 text-sm" style={{ color: 'var(--text-primary)' }}>
                <span style={{ color: 'var(--green)' }}>-</span>{h}
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.it_terms.length > 0 && (
        <div style={S}>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>IT terms</h3>
          <div className="overflow-hidden rounded-lg" style={{ border: '1px solid var(--border-subtle)' }}>
            <table className="min-w-full">
              <thead style={{ background: 'var(--bg-elevated)' }}>
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-medium" style={{ color: 'var(--text-muted)' }}>Term</th>
                  <th className="px-4 py-2 text-left text-xs font-medium" style={{ color: 'var(--text-muted)' }}>Definition</th>
                </tr>
              </thead>
              <tbody>
                {data.it_terms.map((t, i) => (
                  <tr key={i} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <td className="px-4 py-2 text-sm font-semibold" style={{ color: 'var(--accent)' }}>{t.term}</td>
                    <td className="px-4 py-2 text-sm" style={{ color: 'var(--text-secondary)' }}>{t.definition}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {Object.keys(data.interview_questions).length > 0 && (
        <div style={S}>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Interview questions</h3>
          <div className="space-y-2">
            {Object.entries(data.interview_questions).map(([cat, qs]) => (
              <div key={cat} className="overflow-hidden rounded-lg" style={{ border: '1px solid var(--border)' }}>
                <button
                  type="button"
                  onClick={() => setOpenCat(openCat === cat ? null : cat)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium"
                  style={{ background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
                >
                  {cat}
                  <span style={{ color: 'var(--text-muted)' }}>{openCat === cat ? 'Up' : 'Down'}</span>
                </button>
                {openCat === cat && (
                  <ul className="space-y-1.5 border-t px-4 py-3" style={{ borderColor: 'var(--border-subtle)' }}>
                    {qs.map((q, i) => (
                      <li key={i} className="text-sm" style={{ color: 'var(--text-secondary)' }}>- {q}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
