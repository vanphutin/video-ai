import { useState } from 'react'
import toast from 'react-hot-toast'
import { Modal } from './ui/Modal'
import { useSettingsStore } from '../stores/settingsStore'

const inp = { background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '0.5rem', color: 'var(--text-primary)', padding: '0.5rem 0.75rem', fontSize: '0.875rem', width: '100%', boxSizing: 'border-box' as const }

export function TokenManagerPanel() {
  const { tokenStats, updateKeys, resetStats, loadTokenStats } = useSettingsStore()
  const [openaiKey, setOpenaiKey] = useState('')
  const [groqKey, setGroqKey] = useState('')
  const [geminiKey, setGeminiKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const ks = tokenStats?.keys_status

  async function handleSave() {
    setSaving(true)
    try {
      await updateKeys({
        ...(openaiKey ? { OPENAI_API_KEY: openaiKey } : {}),
        ...(groqKey ? { GROQ_API_KEY: groqKey } : {}),
        ...(geminiKey ? { GEMINI_API_KEY: geminiKey } : {}),
      })
      toast.success('Đã lưu API Keys')
      setOpenaiKey(''); setGroqKey(''); setGeminiKey('')
      await loadTokenStats()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi lưu keys')
    } finally { setSaving(false) }
  }

  async function handleReset() {
    setResetting(true)
    try {
      await resetStats(); await loadTokenStats()
      toast.success('Đã reset số liệu')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi reset')
    } finally { setResetting(false); setResetConfirmOpen(false) }
  }

  const S = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1.25rem' }

  return (
    <div className="space-y-4">
      {/* API Keys */}
      <div style={S} className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>API Keys</h2>

        {[
          { label: 'OpenAI API Key', value: openaiKey, setter: setOpenaiKey, ks: ks?.OPENAI_API_KEY },
          { label: 'Groq API Key', value: groqKey, setter: setGroqKey, ks: ks?.GROQ_API_KEY },
          { label: 'Gemini API Key', value: geminiKey, setter: setGeminiKey, ks: ks?.GEMINI_API_KEY },
        ].map(({ label, value, setter, ks: k }) => (
          <div key={label}>
            <label className="mb-1.5 flex items-center gap-2">
              <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>{label}</span>
              {k?.is_configured && (
                <span className="text-xs font-semibold" style={{ color: 'var(--green)' }}>✓ Đã cấu hình</span>
              )}
            </label>
            <input type="password" value={value} onChange={(e) => setter(e.target.value)}
              placeholder={k?.masked || 'Nhập key...'} style={inp} autoComplete="off" />
          </div>
        ))}

        <button type="button" onClick={handleSave} disabled={saving || (!openaiKey && !groqKey && !geminiKey)}
          className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
          style={{ background: (saving || (!openaiKey && !groqKey && !geminiKey)) ? 'var(--bg-elevated)' : 'var(--accent)', cursor: 'pointer' }}>
          {saving ? 'Đang lưu...' : 'Lưu Keys'}
        </button>
      </div>

      {/* Usage Stats */}
      {tokenStats?.stats && (
        <div style={S} className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Thống kê sử dụng</h2>
            <button type="button" onClick={() => setResetConfirmOpen(true)}
              className="rounded-lg px-3 py-1.5 text-xs font-medium"
              style={{ background: 'var(--red-subtle)', color: 'var(--red)', border: '1px solid var(--red)33' }}>
              Reset
            </button>
          </div>
          <div className="rounded-lg overflow-hidden" style={{ border: '1px solid var(--border-subtle)' }}>
            <table className="min-w-full">
              <thead style={{ background: 'var(--bg-elevated)' }}>
                <tr>
                  <th className="px-4 py-2 text-left text-xs font-medium uppercase" style={{ color: 'var(--text-muted)' }}>Chỉ số</th>
                  <th className="px-4 py-2 text-left text-xs font-medium uppercase" style={{ color: 'var(--text-muted)' }}>Giá trị</th>
                </tr>
              </thead>
              <tbody style={{ background: 'var(--bg-surface)' }}>
                {Object.entries(tokenStats.stats).map(([k, v]) => (
                  <tr key={k} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <td className="px-4 py-2 text-sm" style={{ color: 'var(--text-secondary)' }}>{k}</td>
                    <td className="px-4 py-2 text-sm font-mono" style={{ color: 'var(--text-primary)' }}>{String(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={resetConfirmOpen} onClose={() => setResetConfirmOpen(false)} title="Reset số liệu sử dụng" size="sm">
        <p className="text-sm mb-4" style={{ color: 'var(--text-secondary)' }}>Xóa toàn bộ lịch sử sử dụng token. Không thể hoàn tác.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setResetConfirmOpen(false)}
            className="rounded-lg px-4 py-2 text-sm" style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>Hủy</button>
          <button type="button" onClick={handleReset} disabled={resetting}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ background: 'var(--red)' }}>
            {resetting ? 'Đang reset...' : 'Reset'}
          </button>
        </div>
      </Modal>
    </div>
  )
}
