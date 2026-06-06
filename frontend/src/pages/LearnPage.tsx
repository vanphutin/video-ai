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
    load()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId])

  if (!jobId) {
    return <p className="text-sm text-gray-500">Invalid job ID.</p>
  }

  const isLoading = loading[jobId] && !content[jobId]

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">Learning Hub</h1>
        <p className="mt-1 font-mono text-xs text-gray-400">{jobId}</p>
      </div>

      {isLoading && (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      )}

      {error && !isLoading && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-700">{error}</p>
          <button
            type="button"
            onClick={load}
            className="mt-3 rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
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
