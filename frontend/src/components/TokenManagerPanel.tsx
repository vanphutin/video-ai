import { useState } from 'react'
import toast from 'react-hot-toast'
import { Modal } from './ui/Modal'
import { useSettingsStore } from '../stores/settingsStore'

const inputStyle = {
  background: 'var(--bg-elevated)',
  border: '1px solid var(--border)',
  borderRadius: '0.5rem',
  color: 'var(--text-primary)',
  padding: '0.5rem 0.75rem',
  fontSize: '0.875rem',
  width: '100%',
  boxSizing: 'border-box' as const,
}

const panelStyle = {
  background: 'var(--bg-surface)',
  border: '1px solid var(--border)',
  borderRadius: '0.75rem',
  padding: '1.25rem',
}

interface UsageLog {
  timestamp?: string
  provider?: string
  model?: string
  cost_usd?: number
  cost_vnd?: number
  total_tokens?: number
}

interface UsageStats {
  total_prompt_tokens?: number
  total_completion_tokens?: number
  total_tokens?: number
  total_cost_usd?: number
  total_cost_vnd?: number
  logs?: UsageLog[]
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function formatUsd(value: number) {
  return `$${value.toFixed(4)}`
}

function formatVnd(value: number) {
  return `${Math.round(value).toLocaleString()} VND`
}

function providerLabel(value: string | undefined) {
  if (!value) return 'Unknown'
  const lower = value.toLowerCase()
  if (lower === 'openai') return 'OpenAI'
  if (lower === 'azure') return 'Azure'
  if (lower === 'groq') return 'Groq'
  if (lower === 'gemini') return 'Gemini'
  return value
}

export function TokenManagerPanel() {
  const { tokenStats, updateKeys, resetStats, loadTokenStats } = useSettingsStore()
  const [openaiKey, setOpenaiKey] = useState('')
  const [openaiAdminKey, setOpenaiAdminKey] = useState('')
  const [groqKey, setGroqKey] = useState('')
  const [geminiKey, setGeminiKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const keyStatus = tokenStats?.keys_status
  const usageStats = tokenStats?.stats as UsageStats | undefined
  const usageLogs = Array.isArray(usageStats?.logs) ? usageStats.logs.slice(0, 5) : []

  async function handleSave() {
    setSaving(true)
    try {
      await updateKeys({
        ...(openaiKey ? { OPENAI_API_KEY: openaiKey } : {}),
        ...(openaiAdminKey ? { OPENAI_ADMIN_KEY: openaiAdminKey } : {}),
        ...(groqKey ? { GROQ_API_KEY: groqKey } : {}),
        ...(geminiKey ? { GEMINI_API_KEY: geminiKey } : {}),
      })
      toast.success('API keys saved')
      setOpenaiKey('')
      setOpenaiAdminKey('')
      setGroqKey('')
      setGeminiKey('')
      await loadTokenStats()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save API keys')
    } finally {
      setSaving(false)
    }
  }

  async function handleReset() {
    setResetting(true)
    try {
      await resetStats()
      await loadTokenStats()
      toast.success('Usage statistics reset')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not reset usage statistics')
    } finally {
      setResetting(false)
      setResetConfirmOpen(false)
    }
  }

  return (
    <div className="space-y-4">
      <div style={panelStyle} className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>API keys</h2>

        {[
          { label: 'OpenAI API key', value: openaiKey, setter: setOpenaiKey, status: keyStatus?.OPENAI_API_KEY },
          { label: 'OpenAI Admin key', value: openaiAdminKey, setter: setOpenaiAdminKey, status: keyStatus?.OPENAI_ADMIN_KEY },
          { label: 'Groq API key', value: groqKey, setter: setGroqKey, status: keyStatus?.GROQ_API_KEY },
          { label: 'Gemini API key', value: geminiKey, setter: setGeminiKey, status: keyStatus?.GEMINI_API_KEY },
        ].map(({ label, value, setter, status }) => (
          <div key={label}>
            <label className="mb-1.5 flex items-center gap-2">
              <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{label}</span>
              {status?.is_configured && (
                <span className="text-xs font-semibold" style={{ color: 'var(--green)' }}>Configured</span>
              )}
            </label>
            <input
              type="password"
              value={value}
              onChange={(e) => setter(e.target.value)}
              placeholder={status?.masked || 'Enter key...'}
              style={inputStyle}
              autoComplete="off"
            />
          </div>
        ))}

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || (!openaiKey && !openaiAdminKey && !groqKey && !geminiKey)}
          className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
          style={{
            background: saving || (!openaiKey && !openaiAdminKey && !groqKey && !geminiKey) ? 'var(--bg-elevated)' : 'var(--accent)',
            cursor: 'pointer',
          }}
        >
          {saving ? 'Saving...' : 'Save keys'}
        </button>
      </div>

      {usageStats && (
        <div style={panelStyle} className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Usage statistics
            </h2>
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className="rounded-lg px-3 py-1.5 text-xs font-medium"
              style={{ background: 'var(--red-subtle)', color: 'var(--red)', border: '1px solid var(--red)33' }}
            >
              Reset
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Total cost', value: formatUsd(asNumber(usageStats.total_cost_usd)), sub: formatVnd(asNumber(usageStats.total_cost_vnd)) },
              { label: 'Total tokens / chars', value: asNumber(usageStats.total_tokens).toLocaleString(), sub: 'Tracked input + output' },
              { label: 'Input', value: asNumber(usageStats.total_prompt_tokens).toLocaleString(), sub: 'Prompt tokens / TTS chars' },
              { label: 'Output', value: asNumber(usageStats.total_completion_tokens).toLocaleString(), sub: 'Completion tokens' },
            ].map((card) => (
              <div key={card.label} className="rounded-lg p-3" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{card.label}</p>
                <p className="mt-1 text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{card.value}</p>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>{card.sub}</p>
              </div>
            ))}
          </div>

          {usageLogs.length > 0 ? (
            <div className="overflow-hidden rounded-lg" style={{ border: '1px solid var(--border-subtle)' }}>
              <table className="min-w-full text-xs">
                <thead style={{ background: 'var(--bg-elevated)' }}>
                  <tr>
                    <th className="px-3 py-2 text-left font-medium uppercase" style={{ color: 'var(--text-muted)' }}>Provider</th>
                    <th className="px-3 py-2 text-left font-medium uppercase" style={{ color: 'var(--text-muted)' }}>Model</th>
                    <th className="px-3 py-2 text-right font-medium uppercase" style={{ color: 'var(--text-muted)' }}>Cost</th>
                  </tr>
                </thead>
                <tbody style={{ background: 'var(--bg-surface)' }}>
                  {usageLogs.map((log, index) => (
                    <tr key={`${log.timestamp ?? 'usage'}-${index}`} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                      <td className="px-3 py-2 font-semibold" style={{ color: 'var(--text-primary)' }}>{providerLabel(log.provider)}</td>
                      <td className="px-3 py-2 font-mono" style={{ color: 'var(--text-muted)' }}>{log.model || '-'}</td>
                      <td className="px-3 py-2 text-right" style={{ color: 'var(--accent)' }}>{formatUsd(asNumber(log.cost_usd))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-lg p-3 text-sm" style={{ color: 'var(--text-muted)', background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}>
              No usage has been recorded yet.
            </p>
          )}
        </div>
      )}

      <Modal open={resetConfirmOpen} onClose={() => setResetConfirmOpen(false)} title="Reset usage statistics" size="sm">
        <p className="mb-4 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Delete the full token usage history. This cannot be undone.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setResetConfirmOpen(false)}
            className="rounded-lg px-4 py-2 text-sm"
            style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleReset()}
            disabled={resetting}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
            style={{ background: 'var(--red)' }}
          >
            {resetting ? 'Resetting...' : 'Reset'}
          </button>
        </div>
      </Modal>
    </div>
  )
}
