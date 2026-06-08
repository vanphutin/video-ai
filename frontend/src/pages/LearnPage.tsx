import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useLearnStore } from '../stores/learnStore'
import { LearningHub } from '../components/LearningHub'
import { Spinner } from '../components/ui/Spinner'

export function LearnPage() {
  const { jobId } = useParams<{ jobId: string }>()
  const { loadContent, content, loading } = useLearnStore()
  const [error, setError] = useState<string | null>(null)

  async function load() {
    if (!jobId) return
    setError(null)
    try {
      await loadContent(jobId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load content')
    }
  }

  useEffect(() => {
    void Promise.resolve().then(load)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId])

  if (!jobId) {
    return <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Invalid job ID.</p>
  }

  const isLoading = loading[jobId] && !content[jobId]

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>Learning Hub</h1>
        <p className="mt-1 font-mono text-xs" style={{ color: 'var(--text-muted)' }}>{jobId}</p>
      </div>

      {isLoading && (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      )}

      {error && !isLoading && (
        <div className="rounded-lg p-4" style={{ background: 'var(--red-subtle)', border: '1px solid var(--red)' }}>
          <p className="text-sm" style={{ color: 'var(--red)' }}>{error}</p>
          <button
            type="button"
            onClick={load}
            className="mt-3 rounded-md px-4 py-2 text-sm font-medium text-white"
            style={{ background: 'var(--red)' }}
          >
            Try again
          </button>
        </div>
      )}

      {content[jobId] && !error && (
        <LearningHub jobId={jobId} />
      )}
    </div>
  )
}
