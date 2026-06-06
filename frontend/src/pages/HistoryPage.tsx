import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useJobStore } from '../stores/jobStore'
import { JobHistoryTable } from '../components/JobHistoryTable'
import { Spinner } from '../components/ui/Spinner'

export function HistoryPage() {
  const navigate = useNavigate()
  const { history, historyLoaded, loadHistory, downloadJob, deleteJob, changeVoice } = useJobStore()

  useEffect(() => { loadHistory() }, [loadHistory])

  if (!historyLoaded) {
    return <div className="flex justify-center py-16"><Spinner size="lg" /></div>
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Lịch sử dự án</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Quản lý tất cả dự án lồng tiếng đã tạo.</p>
      </div>

      <JobHistoryTable
        rows={history}
        onDownload={(jobId) => downloadJob(jobId, false)}
        onLearn={(jobId) => navigate('/learn/' + jobId)}
        onChangeVoice={async (jobId, engine, voice) => {
          try { await changeVoice(jobId, { tts_engine: engine, tts_voice: voice }); toast.success('Đã cập nhật giọng đọc') }
          catch (err) { toast.error(err instanceof Error ? err.message : 'Lỗi đổi giọng') }
        }}
        onDelete={async (jobId) => {
          try { await deleteJob(jobId); toast.success('Đã xóa dự án') }
          catch (err) { toast.error(err instanceof Error ? err.message : 'Lỗi xóa dự án') }
        }}
      />
    </div>
  )
}
