import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { apiFetch } from '../api/client'
import type { TokenStatsResponse } from '../types'
import { Modal } from './ui/Modal'
import { Spinner } from './ui/Spinner'

interface CostLog {
  timestamp: string
  provider?: string
  feature: string
  model: string
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  cost_usd: number
  cost_vnd: number
}

interface UsageBucket {
  calls?: number
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
  cost_usd?: number
  cost_vnd?: number
}

interface StatsData extends TokenStatsResponse {
  stats: {
    total_prompt_tokens: number
    total_completion_tokens: number
    total_tokens?: number
    total_cost_usd: number
    total_cost_vnd: number
    provider_stats?: Record<string, UsageBucket>
    breakdown_is_partial?: boolean
    monthly_stats?: Record<string, {
      total_prompt_tokens?: number
      total_completion_tokens?: number
      total_tokens?: number
      total_cost_usd?: number
      total_cost_vnd?: number
      provider_stats?: Record<string, UsageBucket>
    }>
    logs: CostLog[]
  }
}

interface OpenAIOfficialUsage {
  start_time: number
  end_time: number
  cost_usd: number
  daily_costs?: { start_time: number; end_time: number; cost_usd: number }[]
  line_items: Record<string, number>
  completions: {
    input_tokens: number
    output_tokens: number
    cached_tokens: number
    audio_input_tokens: number
    audio_output_tokens: number
    total_tokens: number
    requests: number
    models: Record<string, { input_tokens: number; output_tokens: number; requests: number }>
  }
  audio_speeches: {
    characters: number
    requests: number
    models: Record<string, { characters: number; requests: number }>
  }
  total_requests: number
  total_tokens?: number
  endpoint_usage?: Record<string, Record<string, number | string | object>>
}

type TabId = 'cost-stats' | 'cost-keys'
type FeatureCategory = 'quiz' | 'practice' | 'lab' | 'rewriter' | 'other'
type ProviderCategory = 'openai' | 'azure' | 'groq' | 'gemini' | 'edge' | 'other' | 'legacy_unclassified'

const FEATURE_COLORS: Record<FeatureCategory, string> = {
  quiz: '#5b8cff',
  practice: '#b06cf4',
  lab: '#2dd4bf',
  rewriter: '#f59e0b',
  other: '#94a3b8',
}

const FEATURE_LABELS: Record<FeatureCategory, string> = {
  quiz: 'Quiz',
  practice: 'Practice',
  lab: 'Lab',
  rewriter: 'Voiceover',
  other: 'Other',
}

const PROVIDER_COLORS: Record<ProviderCategory, string> = {
  openai: '#22c55e',
  azure: '#38bdf8',
  groq: '#f97316',
  gemini: '#a78bfa',
  edge: '#64748b',
  other: '#94a3b8',
  legacy_unclassified: '#f59e0b',
}

const PROVIDER_LABELS: Record<ProviderCategory, string> = {
  openai: 'OpenAI',
  azure: 'Azure',
  groq: 'Groq',
  gemini: 'Gemini',
  edge: 'Edge TTS',
  other: 'Other',
  legacy_unclassified: 'Legacy unclassified',
}

function classifyFeature(feature: string): FeatureCategory {
  const value = feature.toLowerCase()
  if (value.includes('quiz') || value.includes('trac') || value.includes('nghiem')) return 'quiz'
  if (value.includes('practice') || value.includes('thuc') || value.includes('hanh')) return 'practice'
  if (value.includes('mentor') || value.includes('lab')) return 'lab'
  if (value.includes('voice') || value.includes('tts') || value.includes('dub') || value.includes('long tieng')) return 'rewriter'
  return 'other'
}

function normalizeProvider(log: CostLog): ProviderCategory {
  const value = `${log.provider ?? ''} ${log.model ?? ''} ${log.feature ?? ''}`.toLowerCase()
  if (value.includes('legacy_unclassified')) return 'legacy_unclassified'
  if (value.includes('azure')) return 'azure'
  if (value.includes('openai') || value.includes('gpt') || value.includes('tts-1')) return 'openai'
  if (value.includes('groq') || value.includes('llama') || value.includes('mixtral')) return 'groq'
  if (value.includes('gemini')) return 'gemini'
  if (value.includes('edge')) return 'edge'
  return 'other'
}

function emptyProviderTotals(): Record<ProviderCategory, { costUsd: number; costVnd: number; tokens: number; calls: number }> {
  return {
    openai: { costUsd: 0, costVnd: 0, tokens: 0, calls: 0 },
    azure: { costUsd: 0, costVnd: 0, tokens: 0, calls: 0 },
    groq: { costUsd: 0, costVnd: 0, tokens: 0, calls: 0 },
    gemini: { costUsd: 0, costVnd: 0, tokens: 0, calls: 0 },
    edge: { costUsd: 0, costVnd: 0, tokens: 0, calls: 0 },
    other: { costUsd: 0, costVnd: 0, tokens: 0, calls: 0 },
    legacy_unclassified: { costUsd: 0, costVnd: 0, tokens: 0, calls: 0 },
  }
}

function safeProviderKey(value: string): ProviderCategory {
  const key = value.toLowerCase()
  if (key === 'openai' || key === 'azure' || key === 'groq' || key === 'gemini' || key === 'edge' || key === 'legacy_unclassified') return key
  return 'other'
}

function bucketNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function formatUsd(value: number) {
  return `$${value.toFixed(4)}`
}

function formatVnd(value: number) {
  return `${Math.round(value).toLocaleString()} VND`
}

function endpointMetric(endpoint: Record<string, unknown>, key: string): number {
  const value = endpoint[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

const panelStyle = {
  background: 'var(--bg-surface)',
  border: '1px solid var(--border)',
  borderRadius: '0.75rem',
  padding: '1.25rem',
}

const inputStyle = {
  background: 'var(--bg-elevated)',
  border: '1px solid var(--border)',
  borderRadius: '0.5rem',
  color: 'var(--text-primary)',
  padding: '0.5rem 0.75rem',
  fontSize: '0.875rem',
  width: '100%',
}

export function AiCostModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<TabId>('cost-stats')
  const [data, setData] = useState<StatsData | null>(null)
  const [officialUsage, setOfficialUsage] = useState<OpenAIOfficialUsage | null>(null)
  const [loading, setLoading] = useState(false)
  const [officialLoading, setOfficialLoading] = useState(false)
  const [officialError, setOfficialError] = useState<string | null>(null)
  const [modelFilter, setModelFilter] = useState('all')
  const [providerFilter, setProviderFilter] = useState<'all' | ProviderCategory>('all')
  const [featureFilter, setFeatureFilter] = useState<'all' | FeatureCategory>('all')
  const [sortOrder, setSortOrder] = useState('time-desc')
  const [openaiKey, setOpenaiKey] = useState('')
  const [openaiAdminKey, setOpenaiAdminKey] = useState('')
  const [groqKey, setGroqKey] = useState('')
  const [geminiKey, setGeminiKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [showPwd, setShowPwd] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (open) void fetchStats()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function fetchStats() {
    setLoading(true)
    try {
      const res = await apiFetch<StatsData>('/api/token-manager/stats')
      setData(res)
      if (res.keys_status.OPENAI_ADMIN_KEY?.is_configured) {
        void fetchOfficialUsage()
      } else {
        setOfficialUsage(null)
        setOfficialError('Configure OPENAI_ADMIN_KEY to fetch official OpenAI spend.')
      }
    } catch {
      toast.error('Could not load usage statistics')
    } finally {
      setLoading(false)
    }
  }

  async function fetchOfficialUsage() {
    setOfficialLoading(true)
    setOfficialError(null)
    try {
      const res = await apiFetch<OpenAIOfficialUsage>('/api/token-manager/openai-official')
      setOfficialUsage(res)
    } catch (err) {
      setOfficialUsage(null)
      setOfficialError(err instanceof Error ? err.message : 'Could not fetch OpenAI official usage')
    } finally {
      setOfficialLoading(false)
    }
  }

  async function saveKeys() {
    const payload: Record<string, string> = {}
    if (openaiKey) payload.OPENAI_API_KEY = openaiKey
    if (openaiAdminKey) payload.OPENAI_ADMIN_KEY = openaiAdminKey
    if (groqKey) payload.GROQ_API_KEY = groqKey
    if (geminiKey) payload.GEMINI_API_KEY = geminiKey
    if (!Object.keys(payload).length) {
      toast.error('Enter at least one key')
      return
    }

    setSaving(true)
    try {
      await apiFetch('/api/token-manager/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      toast.success('API keys saved')
      setOpenaiKey('')
      setOpenaiAdminKey('')
      setGroqKey('')
      setGeminiKey('')
      await fetchStats()
    } catch {
      toast.error('Could not save API keys')
    } finally {
      setSaving(false)
    }
  }

  async function resetStats() {
    if (!confirm('Reset all usage statistics?')) return
    try {
      await apiFetch('/api/token-manager/reset', { method: 'POST' })
      toast.success('Usage statistics reset')
      await fetchStats()
    } catch {
      toast.error('Could not reset usage statistics')
    }
  }

  const logs = data?.stats.logs ?? []
  const filteredLogs = logs
    .filter((log) => providerFilter === 'all' || normalizeProvider(log) === providerFilter)
    .filter((log) => modelFilter === 'all' || log.model.toLowerCase().includes(modelFilter))
    .filter((log) => featureFilter === 'all' || classifyFeature(log.feature) === featureFilter)
    .sort((a, b) => {
      if (sortOrder === 'cost-desc') return b.cost_usd - a.cost_usd
      if (sortOrder === 'tokens-desc') return b.total_tokens - a.total_tokens
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    })

  const sumCost = data?.stats.total_cost_usd ?? 0
  const providerTotals = emptyProviderTotals()
  const providerStats = data?.stats.provider_stats
  if (providerStats && Object.keys(providerStats).length > 0) {
    Object.entries(providerStats).forEach(([key, bucket]) => {
      const provider = safeProviderKey(key)
      providerTotals[provider].costUsd += bucketNumber(bucket.cost_usd)
      providerTotals[provider].costVnd += bucketNumber(bucket.cost_vnd)
      providerTotals[provider].tokens += bucketNumber(bucket.total_tokens)
      providerTotals[provider].calls += bucketNumber(bucket.calls)
    })
  } else {
    logs.forEach((log) => {
      const provider = normalizeProvider(log)
      providerTotals[provider].costUsd += log.cost_usd
      providerTotals[provider].costVnd += log.cost_vnd
      providerTotals[provider].tokens += log.total_tokens
      providerTotals[provider].calls += 1
    })
  }
  const providerOrder: ProviderCategory[] = ['openai', 'azure', 'groq', 'gemini', 'edge', 'legacy_unclassified', 'other']
  const officialMonth = officialUsage
    ? new Date(officialUsage.start_time * 1000).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : null

  return (
    <Modal open={open} onClose={onClose} title="AI cost and API keys" size="xl">
      <div className="mb-4 flex gap-1 rounded-lg p-1" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
        {([
          ['cost-stats', 'Usage'],
          ['cost-keys', 'API keys'],
        ] as [TabId, string][]).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className="flex-1 rounded-md py-1.5 text-sm font-medium transition-all"
            style={{
              background: tab === id ? 'var(--bg-surface)' : 'transparent',
              color: tab === id ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && <div className="flex justify-center py-10"><Spinner size="lg" /></div>}

      {!loading && tab === 'cost-stats' && data && (
        <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
          <div style={panelStyle} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--accent)' }}>OpenAI official</p>
                <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  {officialMonth ? `${officialMonth} organization usage` : 'Organization usage'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => void fetchOfficialUsage()}
                disabled={officialLoading || !data.keys_status.OPENAI_ADMIN_KEY?.is_configured}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
              >
                {officialLoading ? 'Syncing...' : 'Refresh official'}
              </button>
            </div>

            {officialError && (
              <p className="rounded-lg p-3 text-sm" style={{ background: 'var(--yellow-subtle)', border: '1px solid var(--yellow)', color: 'var(--yellow)' }}>
                {officialError}
              </p>
            )}

            {officialUsage && (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
{ 
  label: 'Official spend', 
value: `$${parseFloat((Math.ceil(officialUsage.cost_usd * 100) / 100).toFixed(2))} ~ ${Math.round(officialUsage.cost_usd * 25000).toLocaleString('vi-VN')} VND`,
  sub: 'From OpenAI Costs API' 
},
                    { label: 'Total requests', value: officialUsage.total_requests.toLocaleString(), sub: 'All supported Usage API endpoints' },
                    { label: 'Total tokens', value: (officialUsage.total_tokens ?? officialUsage.completions.total_tokens).toLocaleString(), sub: `${officialUsage.completions.requests.toLocaleString()} completion requests` },
                    { label: 'TTS characters', value: officialUsage.audio_speeches.characters.toLocaleString(), sub: `${officialUsage.audio_speeches.requests.toLocaleString()} speech requests` },
                  ].map((card) => (
                    <div key={card.label} className="rounded-lg p-3" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
                      <p className="mb-1 text-xs" style={{ color: 'var(--text-muted)' }}>{card.label}</p>
                      <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{card.value}</p>
                      <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>{card.sub}</p>
                    </div>
                  ))}
                </div>

                {Object.keys(officialUsage.line_items).length > 0 && (
                  <div className="overflow-hidden rounded-lg" style={{ border: '1px solid var(--border-subtle)' }}>
                    <table className="min-w-full text-xs">
                      <thead style={{ background: 'var(--bg-elevated)' }}>
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>Line item</th>
                          <th className="px-3 py-2 text-right font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>Spend</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(officialUsage.line_items)
                          .sort((a, b) => b[1] - a[1])
                          .map(([lineItem, value]) => (
                            <tr key={lineItem} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                              <td className="px-3 py-2" style={{ color: 'var(--text-secondary)' }}>{lineItem}</td>
                              <td className="px-3 py-2 text-right font-mono" style={{ color: 'var(--text-primary)' }}>{formatUsd(value)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {officialUsage.endpoint_usage && Object.keys(officialUsage.endpoint_usage).length > 0 && (
                  <div className="overflow-hidden rounded-lg" style={{ border: '1px solid var(--border-subtle)' }}>
                    <table className="min-w-full text-xs">
                      <thead style={{ background: 'var(--bg-elevated)' }}>
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>Endpoint</th>
                          <th className="px-3 py-2 text-right font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>Requests</th>
                          <th className="px-3 py-2 text-right font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>Tokens</th>
                          <th className="px-3 py-2 text-right font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>Characters</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(officialUsage.endpoint_usage)
                          .filter(([, endpoint]) => {
                            const value = endpoint as Record<string, unknown>
                            return endpointMetric(value, 'requests') || endpointMetric(value, 'input_tokens') || endpointMetric(value, 'output_tokens') || endpointMetric(value, 'characters')
                          })
                          .map(([endpointName, endpoint]) => {
                            const value = endpoint as Record<string, unknown>
                            const tokens =
                              endpointMetric(value, 'total_tokens') ||
                              endpointMetric(value, 'input_tokens') +
                              endpointMetric(value, 'output_tokens') +
                              endpointMetric(value, 'audio_input_tokens') +
                              endpointMetric(value, 'audio_output_tokens')
                            return (
                              <tr key={endpointName} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                                <td className="px-3 py-2 font-mono" style={{ color: 'var(--text-secondary)' }}>{endpointName}</td>
                                <td className="px-3 py-2 text-right" style={{ color: 'var(--text-primary)' }}>{endpointMetric(value, 'requests').toLocaleString()}</td>
                                <td className="px-3 py-2 text-right" style={{ color: 'var(--text-primary)' }}>{tokens.toLocaleString()}</td>
                                <td className="px-3 py-2 text-right" style={{ color: 'var(--text-primary)' }}>{endpointMetric(value, 'characters').toLocaleString()}</td>
                              </tr>
                            )
                          })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>

          {data.stats.breakdown_is_partial && (
            <div className="rounded-lg p-3 text-sm" style={{ background: 'var(--yellow-subtle)', border: '1px solid var(--yellow)', color: 'var(--yellow)' }}>
              Historical provider totals are partial because older detailed logs were capped at 200 rows. New usage is tracked by provider and month from now on.
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Tracked total', value: formatUsd(data.stats.total_cost_usd), sub: formatVnd(data.stats.total_cost_vnd) },
              { label: 'OpenAI', value: formatUsd(providerTotals.openai.costUsd), sub: `${providerTotals.openai.calls} calls` },
              { label: 'Azure', value: formatUsd(providerTotals.azure.costUsd), sub: `${providerTotals.azure.calls} calls` },
              { label: 'Tokens / chars', value: (data.stats.total_tokens ?? data.stats.total_prompt_tokens + data.stats.total_completion_tokens).toLocaleString(), sub: 'Tracked by this app' },
            ].map((card) => (
              <div key={card.label} className="rounded-lg p-3" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
                <p className="mb-1 text-xs" style={{ color: 'var(--text-muted)' }}>{card.label}</p>
                <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{card.value}</p>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>{card.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {providerOrder.map((provider) => {
              const total = providerTotals[provider]
              const pct = sumCost > 0 ? (total.costUsd / sumCost) * 100 : 0
              if (!total.costUsd && !total.calls && provider !== 'openai' && provider !== 'azure') return null
              return (
                <div key={provider} className="rounded-lg p-3" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: PROVIDER_COLORS[provider] }} />
                      {PROVIDER_LABELS[provider]}
                    </span>
                    <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{pct.toFixed(1)}%</span>
                  </div>
                  <div className="mb-2 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--bg-surface)' }}>
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: PROVIDER_COLORS[provider] }} />
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{formatUsd(total.costUsd)}</p>
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{formatVnd(total.costVnd)}</p>
                    </div>
                    <p className="text-right text-xs" style={{ color: 'var(--text-muted)' }}>
                      {total.calls} calls<br />{total.tokens.toLocaleString()} tokens/chars
                    </p>
                  </div>
                </div>
              )
            })}
          </div>

          {sumCost > 0 && (
            <div style={panelStyle}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Provider cost allocation</p>
              <div className="mb-3 flex h-3 w-full overflow-hidden rounded-full" style={{ background: 'var(--bg-elevated)' }}>
                {providerOrder.map((provider) => {
                  const total = providerTotals[provider]
                  const pct = sumCost > 0 ? (total.costUsd / sumCost) * 100 : 0
                  return pct > 0 ? (
                    <div key={provider} style={{ width: `${pct}%`, background: PROVIDER_COLORS[provider] }} title={`${PROVIDER_LABELS[provider]}: ${pct.toFixed(1)}%`} />
                  ) : null
                })}
              </div>
              <div className="flex flex-wrap gap-3">
                {providerOrder.map((provider) => {
                  const total = providerTotals[provider]
                  const pct = sumCost > 0 ? (total.costUsd / sumCost) * 100 : 0
                  return pct > 0 ? (
                    <span key={provider} className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: PROVIDER_COLORS[provider] }} />
                      {PROVIDER_LABELS[provider]}: <b style={{ color: 'var(--text-primary)' }}>{pct.toFixed(1)}%</b>
                    </span>
                  ) : null
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <select value={providerFilter} onChange={(e) => setProviderFilter(e.target.value as 'all' | ProviderCategory)} style={{ ...inputStyle, width: 'auto', flex: 1 }}>
              <option value="all">All providers</option>
              <option value="openai">OpenAI</option>
              <option value="azure">Azure</option>
              <option value="groq">Groq</option>
              <option value="gemini">Gemini</option>
              <option value="edge">Edge TTS</option>
              <option value="legacy_unclassified">Legacy unclassified</option>
              <option value="other">Other</option>
            </select>
            <input
              type="search"
              value={modelFilter === 'all' ? '' : modelFilter}
              onChange={(e) => setModelFilter(e.target.value.trim().toLowerCase() || 'all')}
              placeholder="Filter model..."
              style={{ ...inputStyle, width: 'auto', flex: 1 }}
            />
            <select value={featureFilter} onChange={(e) => setFeatureFilter(e.target.value as 'all' | FeatureCategory)} style={{ ...inputStyle, width: 'auto', flex: 1 }}>
              <option value="all">All features</option>
              <option value="quiz">Quiz</option>
              <option value="practice">Practice</option>
              <option value="lab">AI mentor lab</option>
              <option value="rewriter">Voiceover</option>
            </select>
            <select value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} style={{ ...inputStyle, width: 'auto', flex: 1 }}>
              <option value="time-desc">Newest first</option>
              <option value="cost-desc">Highest cost</option>
              <option value="tokens-desc">Most tokens</option>
            </select>
            <button
              type="button"
              onClick={() => void resetStats()}
              className="rounded-lg px-3 py-1.5 text-xs font-medium"
              style={{ background: 'var(--red-subtle)', color: 'var(--red)', border: '1px solid var(--red)33' }}
            >
              Reset
            </button>
          </div>

          {filteredLogs.length === 0 ? (
            <p className="py-4 text-center text-sm" style={{ color: 'var(--text-muted)' }}>No usage data yet.</p>
          ) : (
            <div className="overflow-hidden rounded-lg" style={{ border: '1px solid var(--border)' }}>
              <table className="min-w-full text-xs">
                <thead style={{ background: 'var(--bg-elevated)' }}>
                  <tr>
                    {['Time', 'Provider', 'Feature', 'Model', 'Tokens', 'Cost'].map((heading, index) => (
                      <th key={heading} className={`px-3 py-2 font-medium ${index > 3 ? 'text-right' : 'text-left'}`} style={{ color: 'var(--text-muted)' }}>
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody style={{ background: 'var(--bg-surface)' }}>
                  {filteredLogs.map((log, index) => {
                    const category = classifyFeature(log.feature)
                    const provider = normalizeProvider(log)
                    return (
                      <tr key={`${log.timestamp}-${index}`} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="px-3 py-2" style={{ color: 'var(--text-muted)' }}>{new Date(log.timestamp).toLocaleString('en-US')}</td>
                        <td className="px-3 py-2 font-semibold" style={{ color: PROVIDER_COLORS[provider] }}>{PROVIDER_LABELS[provider]}</td>
                        <td className="px-3 py-2 font-medium" style={{ color: FEATURE_COLORS[category] }} title={log.feature}>{FEATURE_LABELS[category]}</td>
                        <td className="px-3 py-2 font-mono" style={{ color: 'var(--text-muted)' }}>{log.model}</td>
                        <td className="px-3 py-2 text-right" style={{ color: 'var(--text-secondary)' }}>
                          <span style={{ color: '#60a5fa' }}>{log.prompt_tokens}</span> / <span style={{ color: '#34d399' }}>{log.completion_tokens}</span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div style={{ color: 'var(--accent)' }}>{formatUsd(log.cost_usd)}</div>
                          <div style={{ color: 'var(--text-muted)' }}>{formatVnd(log.cost_vnd)}</div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {!loading && tab === 'cost-keys' && (
        <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
          {[
            { label: 'OpenAI API key', id: 'openai', value: openaiKey, setter: setOpenaiKey, status: data?.keys_status.OPENAI_API_KEY },
            { label: 'OpenAI Admin key', id: 'openai-admin', value: openaiAdminKey, setter: setOpenaiAdminKey, status: data?.keys_status.OPENAI_ADMIN_KEY },
            { label: 'Groq API key', id: 'groq', value: groqKey, setter: setGroqKey, status: data?.keys_status.GROQ_API_KEY },
            { label: 'Gemini API key', id: 'gemini', value: geminiKey, setter: setGeminiKey, status: data?.keys_status.GEMINI_API_KEY },
          ].map(({ label, id, value, setter, status }) => (
            <div key={id}>
              <label className="mb-1.5 flex items-center gap-2">
                <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{label}</span>
                {status?.is_configured && <span className="text-xs font-semibold" style={{ color: 'var(--green)' }}>Configured</span>}
              </label>
              <div className="flex gap-2">
                <input
                  type={showPwd[id] ? 'text' : 'password'}
                  value={value}
                  onChange={(e) => setter(e.target.value)}
                  placeholder={status?.masked || 'Enter key...'}
                  style={{ ...inputStyle, flex: 1 }}
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((prev) => ({ ...prev, [id]: !prev[id] }))}
                  className="rounded-lg px-3 text-sm"
                  style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}
                >
                  {showPwd[id] ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => void saveKeys()}
            disabled={saving || (!openaiKey && !openaiAdminKey && !groqKey && !geminiKey)}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            style={{ background: 'var(--accent)' }}
          >
            {saving ? 'Saving...' : 'Save keys'}
          </button>
        </div>
      )}
    </Modal>
  )
}
