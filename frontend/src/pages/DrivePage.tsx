import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { DriveFilePicker } from '../components/DriveFilePicker'
import { CourseScanPanel } from '../components/CourseScanPanel'
import { TTSVoiceSelector } from '../components/TTSVoiceSelector'
import { ConfirmJobModal } from '../components/ConfirmJobModal'
import { QueuePanel } from '../components/QueuePanel'
import { useDriveStore } from '../stores/driveStore'
import { useJobStore } from '../stores/jobStore'
import { useQueueStore } from '../stores/queueStore'
import { getEngineLabel, getVoiceLabel } from '../utils/voices'
import type { TTSEngine, LessonInfo, ChapterInfo } from '../types'

type Mode = 'picker' | 'course'

const S = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1rem' }

export function DrivePage() {
  const navigate = useNavigate()
  const driveStore = useDriveStore()
  const jobStore = useJobStore()
  const queueStore = useQueueStore()

  const [mode, setMode] = useState<Mode>('picker')
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null)
  const [selectedSrtId, setSelectedSrtId] = useState<string | null>(null)
  const [ttsEngine, setTtsEngine] = useState<TTSEngine>('edge')
  const [ttsVoice, setTtsVoice] = useState<string | null>('vi-VN-HoaiMyNeural')
  const [audioOnly, setAudioOnly] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmMode, setConfirmMode] = useState<'start' | 'queue'>('start')
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const isAuthenticated = driveStore.status?.authenticated ?? false

  useEffect(() => {
    driveStore.checkStatus()
    return () => { if (pollRef.current) clearInterval(pollRef.current) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleConnect() {
    try {
      const url = await driveStore.getAuthUrl()
      window.open(url, '_blank')
      let attempts = 0
      pollRef.current = setInterval(async () => {
        attempts++
        await driveStore.checkStatus()
        if (driveStore.status?.authenticated || attempts >= 15) {
          if (pollRef.current) clearInterval(pollRef.current)
        }
      }, 2000)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi lấy URL xác thực')
    }
  }

  function handleSelectLesson(lesson: LessonInfo, _chapter: ChapterInfo) {
    setSelectedVideoId(lesson.video_id)
    setSelectedSrtId(lesson.srt_id)
  }

  function handleProcessClick() {
    if (!selectedVideoId && !audioOnly) { toast.error('Vui lòng chọn video'); return }
    if (!selectedSrtId && !audioOnly) { toast.error('Vui lòng chọn file SRT'); return }
    setConfirmMode('start')
    setConfirmOpen(true)
  }

  function handleAddToQueueClick() {
    if (!selectedVideoId && !audioOnly) { toast.error('Vui lòng chọn video'); return }
    if (!selectedSrtId && !audioOnly) { toast.error('Vui lòng chọn file SRT'); return }
    setConfirmMode('queue')
    setConfirmOpen(true)
  }

  async function handleConfirm() {
    setConfirmOpen(false)

    if (confirmMode === 'queue') {
      queueStore.addToQueue({
        name: selectedSrtId ?? 'Drive Job',
        type: 'drive',
        videoId: selectedVideoId,
        srtId: selectedSrtId,
        audioOnly,
        ttsEngine,
        ttsVoice,
      })
      toast.success('Đã thêm vào hàng đợi!')
      return
    }

    setSubmitting(true)
    try {
      const jobId = await driveStore.processDriveFiles({
        video_id_or_url: selectedVideoId ?? '',
        srt_id_or_url: selectedSrtId ?? '',
        source_type: 'explorer',
        audio_only: audioOnly,
        tts_engine: ttsEngine,
        tts_voice: ttsVoice,
      })
      jobStore.startJob(jobId)
      jobStore.subscribeSSE(jobId)
      toast.success('Đã bắt đầu xử lý!')
      navigate('/')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi xử lý')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Google Drive</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Duyệt file Drive và xử lý lồng tiếng.</p>
      </div>

      {/* Auth status banner */}
      <div
        className="flex items-center justify-between rounded-xl px-4 py-3"
        style={{
          background: isAuthenticated ? 'var(--green-subtle)' : 'var(--yellow-subtle)',
          border: `1px solid ${isAuthenticated ? 'var(--green)' : 'var(--yellow)'}22`,
        }}
      >
        <span className="text-sm font-medium" style={{ color: isAuthenticated ? 'var(--green)' : 'var(--yellow)' }}>
          {isAuthenticated ? '✓ Đã kết nối Google Drive' : '⚠ Chưa kết nối Google Drive'}
        </span>
        {isAuthenticated ? (
          <button type="button" onClick={() => driveStore.logout()}
            className="rounded-lg px-3 py-1 text-xs font-medium"
            style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>
            Ngắt kết nối
          </button>
        ) : (
          <button type="button" onClick={handleConnect}
            className="rounded-lg px-3 py-1 text-xs font-semibold text-white"
            style={{ background: 'var(--accent)' }}>
            Kết nối
          </button>
        )}
      </div>

      {/* Mode tabs */}
      <div className="flex rounded-xl p-1 gap-1" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
        {(['picker', 'course'] as Mode[]).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)}
            className="flex-1 rounded-lg py-1.5 text-sm font-medium transition-all"
            style={{
              background: mode === m ? 'var(--bg-surface)' : 'transparent',
              color: mode === m ? 'var(--text-primary)' : 'var(--text-muted)',
              boxShadow: mode === m ? '0 1px 3px rgba(0,0,0,0.3)' : 'none',
            }}>
            {m === 'picker' ? 'Duyệt Files' : 'Quét Khóa học'}
          </button>
        ))}
      </div>

      {/* Browser */}
      {mode === 'picker' ? (
        <DriveFilePicker
          isAuthenticated={isAuthenticated}
          selectedVideoId={selectedVideoId}
          selectedSrtId={selectedSrtId}
          onSelectVideo={setSelectedVideoId}
          onSelectSrt={setSelectedSrtId}
          onAuthRequest={handleConnect}
        />
      ) : (
        isAuthenticated && (
          <CourseScanPanel folderId={driveStore.currentFolderId} onSelectLesson={handleSelectLesson} />
        )
      )}

      {/* Options */}
      {isAuthenticated && (
        <div style={S} className="space-y-4">
          <label className="flex items-center gap-3 cursor-pointer">
            <input type="checkbox" checked={audioOnly} onChange={(e) => setAudioOnly(e.target.checked)}
              className="h-4 w-4 rounded" style={{ accentColor: 'var(--accent)' }} />
            <span className="text-sm" style={{ color: 'var(--text-primary)' }}>Chỉ Audio</span>
          </label>

          <TTSVoiceSelector engine={ttsEngine} voice={ttsVoice} onEngineChange={setTtsEngine} onVoiceChange={setTtsVoice} disabled={submitting} />

          {(selectedVideoId || selectedSrtId) && (
            <div className="rounded-lg px-3 py-2 text-xs font-mono space-y-1"
              style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>
              <p>Video: {selectedVideoId ?? '—'}</p>
              <p>SRT: {selectedSrtId ?? '—'}</p>
            </div>
          )}

          <div className="flex gap-2">
            <button type="button" onClick={handleProcessClick} disabled={submitting}
              className="flex-1 rounded-xl py-2.5 text-sm font-semibold text-white transition-all"
              style={{ background: submitting ? 'var(--bg-elevated)' : 'var(--accent)', color: submitting ? 'var(--text-muted)' : '#fff' }}>
              {submitting ? 'Đang xử lý...' : '🚀 Bắt đầu xử lý'}
            </button>
            <button type="button" onClick={handleAddToQueueClick} disabled={submitting}
              className="rounded-xl px-4 py-2.5 text-sm font-semibold transition-all"
              style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>
              📋 Hàng đợi
            </button>
          </div>
        </div>
      )}

      <QueuePanel />

      <ConfirmJobModal
        open={confirmOpen}
        items={[
          { icon: 'fab fa-google-drive', label: 'Nguồn', value: 'Google Drive Explorer' },
          { icon: 'fas fa-video', label: 'Video', value: selectedVideoId ?? '(Chỉ audio)' },
          { icon: 'fas fa-file-lines', label: 'Phụ đề SRT', value: selectedSrtId ?? '—' },
          { icon: 'fas fa-sliders', label: 'Chế độ', value: audioOnly ? 'Chỉ Audio' : 'Video + Audio' },
          { icon: 'fas fa-microphone', label: 'TTS Engine', value: getEngineLabel(ttsEngine), highlight: true },
          { icon: 'fas fa-comment-dots', label: 'Giọng đọc', value: getVoiceLabel(ttsVoice), highlight: true },
        ]}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  )
}
