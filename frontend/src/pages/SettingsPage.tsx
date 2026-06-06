import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { TokenManagerPanel } from '../components/TokenManagerPanel'
import { Modal } from '../components/ui/Modal'
import { Spinner } from '../components/ui/Spinner'
import { useSettingsStore } from '../stores/settingsStore'

const inp = { background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '0.5rem', color: 'var(--text-primary)', padding: '0.5rem 0.75rem', fontSize: '0.875rem' }
const S = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1.25rem' }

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
    if (!newKey.trim()) { toast.error('Key không được để trống'); return }
    setSaving(true)
    try {
      await setKV(newKey.trim(), newValue)
      setNewKey(''); setNewValue('')
      toast.success('Đã lưu')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi lưu setting')
    } finally { setSaving(false) }
  }

  async function handleEditSave(key: string) {
    try { await setKV(key, editingValue); setEditingKey(null); toast.success('Đã cập nhật') }
    catch (err) { toast.error(err instanceof Error ? err.message : 'Lỗi cập nhật') }
  }

  async function handleDelete(key: string) {
    try { await deleteKV(key); toast.success('Đã xóa') }
    catch (err) { toast.error(err instanceof Error ? err.message : 'Lỗi xóa') }
    finally { setDeleteConfirmKey(null) }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Cài đặt</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Quản lý API Keys, thống kê và cài đặt ứng dụng.</p>
      </div>

      <TokenManagerPanel />

      {/* KV Store */}
      <div style={S} className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Cài đặt ứng dụng</h2>

        {loading ? (
          <div className="flex justify-center py-4"><Spinner /></div>
        ) : (
          <>
            {Object.keys(kv).length > 0 ? (
              <div className="rounded-lg overflow-hidden" style={{ border: '1px solid var(--border-subtle)' }}>
                <table className="min-w-full">
                  <thead style={{ background: 'var(--bg-elevated)' }}>
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium uppercase" style={{ color: 'var(--text-muted)' }}>Key</th>
                      <th className="px-4 py-2 text-left text-xs font-medium uppercase" style={{ color: 'var(--text-muted)' }}>Value</th>
                      <th className="px-4 py-2 text-right text-xs" style={{ color: 'var(--text-muted)' }}></th>
                    </tr>
                  </thead>
                  <tbody style={{ background: 'var(--bg-surface)' }}>
                    {Object.entries(kv).map(([k, v]) => (
                      <tr key={k} className="border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="px-4 py-2 text-sm font-mono" style={{ color: 'var(--text-secondary)' }}>{k}</td>
                        <td className="px-4 py-2 text-sm">
                          {editingKey === k ? (
                            <input type="text" value={editingValue} autoFocus
                              onChange={(e) => setEditingValue(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') handleEditSave(k); if (e.key === 'Escape') setEditingKey(null) }}
                              style={{ ...inp, padding: '0.25rem 0.5rem' }} />
                          ) : (
                            <span className="cursor-pointer" style={{ color: 'var(--text-primary)' }}
                              onClick={() => { setEditingKey(k); setEditingValue(v) }}
                              title="Nhấn để sửa">
                              {v || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>trống</span>}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <div className="flex justify-end gap-1">
                            {editingKey === k ? (
                              <>
                                <button type="button" onClick={() => handleEditSave(k)}
                                  className="rounded px-2 py-1 text-xs font-medium" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>Lưu</button>
                                <button type="button" onClick={() => setEditingKey(null)}
                                  className="rounded px-2 py-1 text-xs" style={{ color: 'var(--text-muted)' }}>Hủy</button>
                              </>
                            ) : (
                              <button type="button" onClick={() => setDeleteConfirmKey(k)}
                                className="rounded px-2 py-1 text-xs" style={{ background: 'var(--red-subtle)', color: 'var(--red)' }}>Xóa</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm italic" style={{ color: 'var(--text-muted)' }}>Chưa có cài đặt nào.</p>
            )}

            <div className="flex gap-2">
              <input type="text" placeholder="Key" value={newKey} onChange={(e) => setNewKey(e.target.value)} style={{ ...inp, flex: 1 }} />
              <input type="text" placeholder="Value" value={newValue} onChange={(e) => setNewValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleAdd() }} style={{ ...inp, flex: 1 }} />
              <button type="button" onClick={handleAdd} disabled={saving || !newKey.trim()}
                className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
                style={{ background: 'var(--accent)', whiteSpace: 'nowrap' }}>
                Thêm
              </button>
            </div>
          </>
        )}
      </div>

      <Modal open={!!deleteConfirmKey} onClose={() => setDeleteConfirmKey(null)} title="Xóa cài đặt" size="sm">
        <p className="text-sm mb-4" style={{ color: 'var(--text-secondary)' }}>
          Xóa key <span className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>{deleteConfirmKey}</span>?
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setDeleteConfirmKey(null)}
            className="rounded-lg px-4 py-2 text-sm" style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>Hủy</button>
          <button type="button" onClick={() => deleteConfirmKey && handleDelete(deleteConfirmKey)}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ background: 'var(--red)' }}>Xóa</button>
        </div>
      </Modal>
    </div>
  )
}
