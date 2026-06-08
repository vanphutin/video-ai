import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useJobStore } from '../stores/jobStore'
import { JobHistoryTable } from '../components/JobHistoryTable'
import { Spinner } from '../components/ui/Spinner'

export function HistoryPage() {
  const navigate = useNavigate()
  const {
    history,
    historyLoaded,
    loadHistory,
    downloadJob,
    deleteJob,
    changeVoice,
    startJob,
    subscribeSSE,
  } = useJobStore()

  useEffect(() => {
    loadHistory()
    const id = window.setInterval(() => {
      loadHistory()
    }, 3000)
    return () => window.clearInterval(id)
  }, [loadHistory])

  if (!historyLoaded) {
    return <div className="flex justify-center py-16"><Spinner size="lg" /></div>
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>History</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Manage processed videos and audio.</p>
      </div>

      <JobHistoryTable
        rows={history}
        onDownload={(jobId) => downloadJob(jobId, false)}
        onLearn={(jobId) => navigate('/learn/' + jobId)}
        onChangeVoice={async (jobId, engine, voice) => {
          try {
            await changeVoice(jobId, { tts_engine: engine, tts_voice: voice })
            startJob(jobId)
            subscribeSSE(jobId)
            toast.success('Started voice change')
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Voice change failed')
          }
        }}
        onDelete={async (jobId) => {
          try {
            await deleteJob(jobId)
            toast.success('Deleted project')
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Delete failed')
          }
        }}
      />
    </div>
  )
}
