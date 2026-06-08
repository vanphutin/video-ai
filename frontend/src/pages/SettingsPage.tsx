import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { TokenManagerPanel } from '../components/TokenManagerPanel'
import { Modal } from '../components/ui/Modal'
import { Spinner } from '../components/ui/Spinner'
import { useSettingsStore } from '../stores/settingsStore'

const inputStyle = {
  background: 'var(--bg-elevated)',
  border: '1px solid var(--border)',
  borderRadius: '0.5rem',
  color: 'var(--text-primary)',
  padding: '0.5rem 0.75rem',
  fontSize: '0.875rem',
}

const panelStyle = {
  background: 'var(--bg-surface)',
  border: '1px solid var(--border)',
  borderRadius: '0.75rem',
  padding: '1.25rem',
}

export function SettingsPage() {
  const { kv, loading, loadTokenStats, loadKV, setKV, deleteKV } = useSettingsStore()
  const [newKey, setNewKey] = useState('')
  const [newValue, setNewValue] = useState('')
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [editingValue, setEditingValue] = useState('')
  const [deleteConfirmKey, setDeleteConfirmKey] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    loadTokenStats().catch(() => {})
    loadKV().catch(() => {})
  }, [loadTokenStats, loadKV])

  async function handleAdd() {
    if (!newKey.trim()) {
      toast.error('Key is required')
      return
    }

    setSaving(true)
    try {
      await setKV(newKey.trim(), newValue)
      setNewKey('')
      setNewValue('')
      toast.success('Setting saved')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save setting')
    } finally {
      setSaving(false)
    }
  }

  async function handleEditSave(key: string) {
    try {
      await setKV(key, editingValue)
      setEditingKey(null)
      toast.success('Setting updated')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update setting')
    }
  }

  async function handleDelete(key: string) {
    try {
      await deleteKV(key)
      toast.success('Setting deleted')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete setting')
    } finally {
      setDeleteConfirmKey(null)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Settings</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
          Manage API keys, usage statistics, and application settings.
        </p>
      </div>

      <TokenManagerPanel />

      <div style={panelStyle} className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
          Application settings
        </h2>

        {loading ? (
          <div className="flex justify-center py-4"><Spinner /></div>
        ) : (
          <>
            {Object.keys(kv).length > 0 ? (
              <div className="overflow-hidden rounded-lg" style={{ border: '1px solid var(--border-subtle)' }}>
                <table className="min-w-full">
                  <thead style={{ background: 'var(--bg-elevated)' }}>
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium uppercase" style={{ color: 'var(--text-muted)' }}>Key</th>
                      <th className="px-4 py-2 text-left text-xs font-medium uppercase" style={{ color: 'var(--text-muted)' }}>Value</th>
                      <th className="px-4 py-2 text-right text-xs" style={{ color: 'var(--text-muted)' }} />
                    </tr>
                  </thead>
                  <tbody style={{ background: 'var(--bg-surface)' }}>
                    {Object.entries(kv).map(([key, value]) => (
                      <tr key={key} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="px-4 py-2 font-mono text-sm" style={{ color: 'var(--text-secondary)' }}>{key}</td>
                        <td className="px-4 py-2 text-sm">
                          {editingKey === key ? (
                            <input
                              type="text"
                              value={editingValue}
                              autoFocus
                              onChange={(e) => setEditingValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleEditSave(key)
                                if (e.key === 'Escape') setEditingKey(null)
                              }}
                              style={{ ...inputStyle, padding: '0.25rem 0.5rem' }}
                            />
                          ) : (
                            <button
                              type="button"
                              className="text-left"
                              style={{ color: 'var(--text-primary)' }}
                              onClick={() => {
                                setEditingKey(key)
                                setEditingValue(value)
                              }}
                              title="Click to edit"
                            >
                              {value || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>empty</span>}
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <div className="flex justify-end gap-1">
                            {editingKey === key ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleEditSave(key)}
                                  className="rounded px-2 py-1 text-xs font-medium"
                                  style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingKey(null)}
                                  className="rounded px-2 py-1 text-xs"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmKey(key)}
                                className="rounded px-2 py-1 text-xs"
                                style={{ background: 'var(--red-subtle)', color: 'var(--red)' }}
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm italic" style={{ color: 'var(--text-muted)' }}>No settings yet.</p>
            )}

            <div className="flex gap-2">
              <input type="text" placeholder="Key" value={newKey} onChange={(e) => setNewKey(e.target.value)} style={{ ...inputStyle, flex: 1 }} />
              <input
                type="text"
                placeholder="Value"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void handleAdd() }}
                style={{ ...inputStyle, flex: 1 }}
              />
              <button
                type="button"
                onClick={() => void handleAdd()}
                disabled={saving || !newKey.trim()}
                className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
                style={{ background: 'var(--accent)', whiteSpace: 'nowrap' }}
              >
                Add
              </button>
            </div>
          </>
        )}
      </div>

      <Modal open={!!deleteConfirmKey} onClose={() => setDeleteConfirmKey(null)} title="Delete setting" size="sm">
        <p className="mb-4 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Delete key <span className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>{deleteConfirmKey}</span>?
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteConfirmKey(null)}
            className="rounded-lg px-4 py-2 text-sm"
            style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => deleteConfirmKey && void handleDelete(deleteConfirmKey)}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
            style={{ background: 'var(--red)' }}
          >
            Delete
          </button>
        </div>
      </Modal>
    </div>
  )
}
