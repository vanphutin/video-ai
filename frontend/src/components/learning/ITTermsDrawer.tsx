import { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import { discoverTerms } from '../../api/processing'
import { Spinner } from '../ui/Spinner'

interface ITTermsDrawerProps {
  open: boolean
  onClose: () => void
  videoName: string
  videoId: string
  srtId: string
  sourceType: 'link' | 'explorer'
  onConfirm: (customTerms: string[]) => void
}

export function ITTermsDrawer({ open, onClose, videoName, videoId, srtId, sourceType, onConfirm }: ITTermsDrawerProps) {
  const [loading, setLoading] = useState(false)
  const [terms, setTerms] = useState<string[]>([])
  const [mappings, setMappings] = useState<Record<string, string>>({})
  const [newTerm, setNewTerm] = useState('')
  const [topic, setTopic] = useState('general')

  useEffect(() => {
    if (open && srtId) {
      loadTerms()
    }
  }, [open, srtId])

  async function loadTerms() {
    setLoading(true)
    try {
      const res = await discoverTerms({
        video_id_or_url: videoId,
        srt_id_or_url: srtId,
        source_type: sourceType,
      })
      setTerms(res.preserved_terms || [])
      setMappings(res.bad_translation_mapping || {})
      setTopic(res.topic || 'general')
    } catch (err) {
      toast.error('Failed to discover glossary terms')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  function handleAddTerm() {
    const trimmed = newTerm.trim()
    if (!trimmed) return
    if (terms.includes(trimmed)) {
      toast.error('Term already exists')
      return
    }
    setTerms([...terms, trimmed])
    setNewTerm('')
  }

  function handleRemoveTerm(termToRemove: string) {
    setTerms(terms.filter((t) => t !== termToRemove))
  }

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity duration-300 ${
          open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={onClose}
      />

      {/* Slide-over Drawer */}
      <div
        className={`fixed right-0 top-0 z-50 h-screen w-full max-w-lg border-l border-white/10 bg-black/40 backdrop-blur-xl transition-all duration-300 ease-in-out ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
        style={{
          boxShadow: '-10px 0 30px rgba(0, 0, 0, 0.5)',
          background: 'rgba(20, 20, 25, 0.85)',
        }}
      >
        <div className="flex h-full flex-col p-6">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div>
              <h3 className="text-lg font-bold text-white">Technical terms review</h3>
              <p className="mt-0.5 text-xs text-zinc-400 truncate max-w-xs">{videoName}</p>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/5 hover:text-white transition-all"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto py-6 space-y-6 scrollbar-thin">
            {loading ? (
              <div className="flex h-64 flex-col items-center justify-center space-y-3">
                <Spinner />
                <span className="text-sm text-zinc-400">Analyzing subtitles & extracting glossary...</span>
              </div>
            ) : (
              <>
                {/* Meta details */}
                <div className="rounded-xl border border-white/5 bg-white/5 p-4 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-400">Detected Topic:</span>
                    <span className="font-semibold text-sky-400 uppercase tracking-wider text-xs">{topic}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-400">Preserved terms count:</span>
                    <span className="font-semibold text-white">{terms.length}</span>
                  </div>
                </div>

                {/* Add new term */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Add Custom Term</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newTerm}
                      onChange={(e) => setNewTerm(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddTerm()}
                      placeholder="e.g., Kubernetes, React, Docker"
                      className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-sky-500 focus:outline-none transition-all"
                    />
                    <button
                      onClick={handleAddTerm}
                      className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 active:scale-95 transition-all"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Preserved Terms List */}
                <div className="space-y-3">
                  <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                    Preserved Terms (Will NOT be translated)
                  </label>
                  <div className="flex flex-wrap gap-2 max-h-60 overflow-y-auto p-1 border border-white/5 bg-white/5 rounded-lg">
                    {terms.length === 0 ? (
                      <span className="text-xs text-zinc-500 p-2">No preserved terms discovered.</span>
                    ) : (
                      terms.map((term) => (
                        <div
                          key={term}
                          className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-1 text-xs text-sky-300"
                        >
                          <span>{term}</span>
                          <button
                            onClick={() => handleRemoveTerm(term)}
                            className="rounded-full hover:bg-sky-500/20 p-0.5 text-sky-400 hover:text-sky-200 transition-colors"
                          >
                            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Translation Mappings */}
                {Object.keys(mappings).length > 0 && (
                  <div className="space-y-3">
                    <label className="text-xs font-semibold text-zinc-400 uppercase tracking-wider block">
                      Discovered Translation Dictionary
                    </label>
                    <div className="rounded-lg border border-white/10 overflow-hidden text-xs">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-white/5 border-b border-white/10 text-zinc-400">
                            <th className="p-2 font-semibold">Source term (EN)</th>
                            <th className="p-2 font-semibold">Target mapping (VI)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5 text-zinc-300">
                          {Object.entries(mappings).map(([key, val]) => (
                            <tr key={key} className="hover:bg-white/5">
                              <td className="p-2 font-mono text-white">{key}</td>
                              <td className="p-2">{val}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-white/10 pt-4 flex justify-end gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-white/10 px-4 py-2 text-sm font-semibold text-zinc-300 hover:bg-white/5 transition-all"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                onConfirm(terms)
                onClose()
              }}
              disabled={loading}
              className="rounded-lg bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50 transition-all active:scale-95"
            >
              Apply & Start Session
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
