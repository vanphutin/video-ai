import { useState, useEffect } from 'react'
import { Modal } from './ui/Modal'
import { Spinner } from './ui/Spinner'
import { TTSVoiceSelector } from './TTSVoiceSelector'
import toast from 'react-hot-toast'
import { apiFetch } from '../api/client'
import type { TokenStatsResponse } from '../types'
import type { TTSEngine } from '../types'

interface CostLog {
  timestamp: string
  feature: string
  model: string
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  cost_usd: number
  cost_vnd: number
}

interface StatsData extends TokenStatsResponse {
  stats: {
    total_prompt_tokens: number
    total_completion_tokens: number
    total_cost_usd: number
    total_cost_vnd: number
    logs: CostLog[]
  }
}

type TabId = 'cost-stats' | 'cost-keys'

const FEATURE_COLORS: Record<string, string> = {
  quiz: '#3b82f6',
  practice: '#a855f7',
  lab: '#10b981',
  rewriter: '#f59e0b',
  other: '#64748b',
}

function classifyFeature(feature: string): string {
  const f = feature.toLowerCase()
  if (f.includes('trắc nghiệm')) return 'quiz'
  if (f.includes('thực hành') && !f.includes('mentor')) return 'practice'
  if (f.includes('mentor') || f.includes('lab')) return 'lab'
  if (f.includes('lồng tiếng') || f.includes('tts') || f.includes('giọng nói')) return 'rewriter'
  return 'other'
}

const S = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1.25rem' }
const inp = { background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '0.5rem', color: 'var(--text-primary)', padding: '0.5rem 0.75rem', fontSize: '0.875rem', width: '100%' }

export function AiCostModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<TabId>('cost-stats')
  const [data, setData] = useState<StatsData | null>(null)
  const [loading, setLoading] = useState(false)
  const [modelFilter, setModelFilter] = useState('all')
  const [featureFilter, setFeatureFilter] = useState('all')
  const [sortOrder, setSortOrder] = useState('time-desc')
  const [openaiKey, setOpenaiKey] = useState('')
  const [groqKey, setGroqKey] = useState('')
  const [geminiKey, setGeminiKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [showPwd, setShowPwd] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (open) fetchStats()
  }, [open])

  async function fetchStats() {
    setLoading(true)
    try {
      const res = await apiFetch<StatsData>('/api/token-manager/stats')
      setData(res)
    } catch { toast.error('Lỗi tải thống kê') }
    finally { setLoading(false) }
  }

  async function saveKeys() {
    const payload: Record<string, string> = {}
    if (openaiKey) payload.OPENAI_API_KEY = openaiKey
    if (groqKey) payload.GROQ_API_KEY = groqKey
    if (geminiKey) payload.GEMINI_API_KEY = geminiKey
    if (!Object.keys(payload).length) { toast.error('Nhập ít nhất một key'); return }
    setSaving(true)
    try {
      await apiFetch('/api/token-manager/keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      toast.success('Đã lưu API Keys')
      setOpenaiKey(''); setGroqKey(''); setGeminiKey('')
      await fetchStats()
    } catch { toast.error('Lỗi lưu keys') }
    finally { setSaving(false) }
  }

  async function resetStats() {
    if (!confirm('Reset toàn bộ số liệu sử dụng?')) return
    try {
      await apiFetch('/api/token-manager/reset', { method: 'POST' })
      toast.success('Đã reset'); fetchStats()
    } catch { toast.error('Lỗi reset') }
  }

  const logs = data?.stats.logs ?? []
  const filteredLogs = logs
    .filter((l) => modelFilter === 'all' || l.model.toLowerCase().includes(modelFilter))
    .filter((l) => featureFilter === 'all' || classifyFeature(l.feature) === featureFilter)
    .sort((a, b) => {
      if (sortOrder === 'cost-desc') return b.cost_usd - a.cost_usd
      if (sortOrder === 'tokens-desc') return b.total_tokens - a.total_tokens
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    })

  // Chart data
  const sumCost = data?.stats.total_cost_usd ?? 0
  const catTotals = { quiz: 0, practice: 0, lab: 0, rewriter: 0, other: 0 } as Record<string, number>
  logs.forEach((l) => { catTotals[classifyFeature(l.feature)] += l.cost_usd })

  return (
    <Modal open={open} onClose={onClose} title="Chi phí AI & API Keys" size="xl">
      {/* Sub-tabs */}
      <div className="flex rounded-lg p-1 mb-4 gap-1" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
        {([['cost-stats', '📊 Thống kê'], ['cost-keys', '🔑 API Keys']] as [TabId, string][]).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)}
            className="flex-1 rounded-md py-1.5 text-sm font-medium transition-all"
            style={{ background: tab === id ? 'var(--bg-surface)' : 'transparent', color: tab === id ? 'var(--text-primary)' : 'var(--text-muted)' }}>
            {label}
          </button>
        ))}
      </div>

      {loading && <div className="flex justify-center py-10"><Spinner size="lg" /></div>}

      {!loading && tab === 'cost-stats' && data && (
        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Tokens vào', value: data.stats.total_prompt_tokens.toLocaleString() },
              { label: 'Tokens ra', value: data.stats.total_completion_tokens.toLocaleString() },
              { label: 'Tổng USD', value: `$${data.stats.total_cost_usd.toFixed(4)}` },
              { label: 'Tổng VND', value: `${Math.round(data.stats.total_cost_vnd).toLocaleString()}đ` },
            ].map((c) => (
              <div key={c.label} className="rounded-lg p-3 text-center" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
                <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>{c.label}</p>
                <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{c.value}</p>
              </div>
            ))}
          </div>

          {/* Stacked bar chart */}
          {sumCost > 0 && (
            <div style={S}>
              <p className="text-xs font-semibold mb-2 uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Phân bổ chi phí</p>
              <div className="flex h-3 w-full rounded-full overflow-hidden mb-3" style={{ background: 'var(--bg-elevated)' }}>
                {Object.entries(catTotals).map(([key, cost]) => {
                  const pct = sumCost > 0 ? (cost / sumCost) * 100 : 0
                  return pct > 0 ? (
                    <div key={key} style={{ width: `${pct}%`, background: FEATURE_COLORS[key] }} title={`${key}: ${pct.toFixed(1)}%`} />
                  ) : null
                })}
              </div>
              <div className="flex flex-wrap gap-3">
                {Object.entries(catTotals).map(([key, cost]) => {
                  const pct = sumCost > 0 ? (cost / sumCost) * 100 : 0
                  return pct > 0 ? (
                    <span key={key} className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: FEATURE_COLORS[key] }} />
                      {key}: <b style={{ color: 'var(--text-primary)' }}>{pct.toFixed(1)}%</b>
                    </span>
                  ) : null
                })}
              </div>
            </div>
          )}

          {/* Filters */}
          <div className="flex flex-wrap gap-2">
            <select value={featureFilter} onChange={(e) => setFeatureFilter(e.target.value)} style={{ ...inp, width: 'auto', flex: 1 }}>
              <option value="all">Tất cả tính năng</option>
              <option value="quiz">Trắc nghiệm</option>
              <option value="practice">Thực hành</option>
              <option value="lab">AI Mentor Lab</option>
              <option value="rewriter">Lồng tiếng</option>
            </select>
            <select value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} style={{ ...inp, width: 'auto', flex: 1 }}>
              <option value="time-desc">Mới nhất</option>
              <option value="cost-desc">Chi phí cao</option>
              <option value="tokens-desc">Tokens nhiều</option>
            </select>
            <button type="button" onClick={resetStats} className="rounded-lg px-3 py-1.5 text-xs font-medium"
              style={{ background: 'var(--red-subtle)', color: 'var(--red)', border: '1px solid var(--red)33' }}>
              Reset
            </button>
          </div>

          {/* Logs table */}
          {filteredLogs.length === 0 ? (
            <p className="text-sm text-center py-4" style={{ color: 'var(--text-muted)' }}>Chưa có dữ liệu</p>
          ) : (
            <div className="rounded-lg overflow-hidden" style={{ border: '1px solid var(--border)' }}>
              <table className="min-w-full text-xs">
                <thead style={{ background: 'var(--bg-elevated)' }}>
                  <tr>
                    {['Thời gian', 'Tính năng', 'Model', 'Tokens', 'Chi phí'].map((h, i) => (
                      <th key={h} className={`px-3 py-2 font-medium ${i > 2 ? 'text-right' : 'text-left'}`} style={{ color: 'var(--text-muted)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody style={{ background: 'var(--bg-surface)' }}>
                  {filteredLogs.map((log, i) => (
                    <tr key={i} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                      <td className="px-3 py-2" style={{ color: 'var(--text-muted)' }}>{new Date(log.timestamp).toLocaleString('vi-VN')}</td>
                      <td className="px-3 py-2 font-medium" style={{ color: FEATURE_COLORS[classifyFeature(log.feature)] }}>{log.feature}</td>
                      <td className="px-3 py-2 font-mono" style={{ color: 'var(--text-muted)' }}>{log.model}</td>
                      <td className="px-3 py-2 text-right" style={{ color: 'var(--text-secondary)' }}>
                        <span style={{ color: '#60a5fa' }}>{log.prompt_tokens}</span>/{<span style={{ color: '#34d399' }}>{log.completion_tokens}</span>}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div style={{ color: 'var(--accent)' }}>${log.cost_usd.toFixed(4)}</div>
                        <div style={{ color: 'var(--text-muted)' }}>{Math.round(log.cost_vnd).toLocaleString()}đ</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {!loading && tab === 'cost-keys' && (
        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
          {[
            { label: 'OpenAI API Key', id: 'openai', value: openaiKey, setter: setOpenaiKey, ks: data?.keys_status.OPENAI_API_KEY },
            { label: 'Groq API Key', id: 'groq', value: groqKey, setter: setGroqKey, ks: data?.keys_status.GROQ_API_KEY },
            { label: 'Gemini API Key', id: 'gemini', value: geminiKey, setter: setGeminiKey, ks: data?.keys_status.GEMINI_API_KEY },
          ].map(({ label, id, value, setter, ks }) => (
            <div key={id}>
              <label className="mb-1.5 flex items-center gap-2">
                <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{label}</span>
                {ks?.is_configured && <span className="text-xs font-semibold" style={{ color: 'var(--green)' }}>✓ Đã cấu hình</span>}
              </label>
              <div className="flex gap-2">
                <input
                  type={showPwd[id] ? 'text' : 'password'}
                  value={value}
                  onChange={(e) => setter(e.target.value)}
                  placeholder={ks?.masked || 'Nhập key...'}
                  style={{ ...inp, flex: 1 }}
                  autoComplete="off"
                />
                <button type="button" onClick={() => setShowPwd((p) => ({ ...p, [id]: !p[id] }))}
                  className="rounded-lg px-3 text-sm" style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
                  {showPwd[id] ? '🙈' : '👁'}
                </button>
              </div>
            </div>
          ))}
          <button type="button" onClick={saveKeys} disabled={saving || (!openaiKey && !groqKey && !geminiKey)}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            style={{ background: 'var(--accent)' }}>
            {saving ? 'Đang lưu...' : 'Lưu Keys'}
          </button>
        </div>
      )}
    </Modal>
  )
}

// Unused TTSVoiceSelector import suppression
void TTSVoiceSelector
