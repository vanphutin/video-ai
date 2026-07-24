import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { TTSVoiceSelector } from '../components/TTSVoiceSelector'
import { ProgressCard } from '../components/ProgressCard'
import { YouTubeDubPlayer } from '../components/YouTubeDubPlayer'
import { processYouTube } from '../api/youtube'
import { useJobStore } from '../stores/jobStore'
import type { TTSEngine } from '../types'

type OutputMode = 'online' | 'video' | 'audio'

function getYouTubeVideoId(value: string): string | null {
  try {
    const parsed = new URL(value.trim())
    const host = parsed.hostname.toLowerCase()
    if (host === 'youtu.be') return parsed.pathname.split('/').filter(Boolean)[0] ?? null
    if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) return null
    if (parsed.pathname === '/watch') return parsed.searchParams.get('v')
    const parts = parsed.pathname.split('/').filter(Boolean)
    if (['shorts', 'embed', 'live'].includes(parts[0])) return parts[1] ?? null
    return null
  } catch {
    return null
  }
}

export function YouTubePage() {
  const navigate = useNavigate()
  const jobStore = useJobStore()
  const [url, setUrl] = useState('')
  const [submittedVideoId, setSubmittedVideoId] = useState<string | null>(null)
  const [mode, setMode] = useState<OutputMode>('online')
  const [ttsEngine, setTtsEngine] = useState<TTSEngine>('edge')
  const [ttsVoice, setTtsVoice] = useState<string | null>('vi-VN-HoaiMyNeural')
  const [bgVolume, setBgVolume] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const activeJob = activeJobId ? jobStore.activeJobs[activeJobId] : null
  const audioOnly = mode !== 'video'

  async function submit() {
    const videoId = getYouTubeVideoId(url)
    if (!videoId) {
      toast.error('Hãy nhập URL YouTube hợp lệ')
      return
    }
    setSubmitting(true)
    try {
      const response = await processYouTube({
        url: url.trim(),
        onlineMode: mode === 'online',
        audioOnly,
        ttsEngine,
        ttsVoice,
        bgVolume: mode === 'video' ? bgVolume : 0,
      })
      jobStore.startJob(response.job_id)
      jobStore.subscribeSSE(response.job_id)
      setActiveJobId(response.job_id)
      setSubmittedVideoId(videoId)
      toast.success(mode === 'online' ? 'Đang tạo audio để xem trực tuyến' : 'Đã thêm video YouTube vào hàng đợi')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể tạo tác vụ YouTube')
    } finally {
      setSubmitting(false)
    }
  }

  const card = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1rem' }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Dịch video YouTube</h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
          Xem video YouTube với giọng đọc tiếng Việt mà không cần tải video về máy.
        </p>
      </div>

      <div style={card} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>URL YouTube</label>
          <input type="url" value={url} onChange={(event) => setUrl(event.target.value)}
            placeholder="https://www.youtube.com/watch?v=..." disabled={submitting}
            className="w-full rounded-lg px-3 py-2.5 text-sm outline-none"
            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} />
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-secondary)' }}>Chế độ đầu ra</legend>
          {([
            ['online', 'Xem trực tuyến', 'Không tải video; YouTube Embed + audio Việt đồng bộ'],
            ['video', 'Xuất video MP4', 'Tải video tạm thời để ghép giọng đọc'],
            ['audio', 'Chỉ audio MP3', 'Không tải video, chỉ tạo file giọng đọc'],
          ] as const).map(([value, label, description]) => (
            <label key={value} className="flex cursor-pointer gap-3 rounded-lg p-3" style={{ background: mode === value ? 'var(--accent-subtle)' : 'var(--bg-elevated)', border: '1px solid var(--border)' }}>
              <input type="radio" name="youtube-mode" value={value} checked={mode === value} onChange={() => setMode(value)} disabled={submitting} />
              <span><span className="block text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{label}</span>
                <span className="block text-xs" style={{ color: 'var(--text-muted)' }}>{description}</span></span>
            </label>
          ))}
        </fieldset>

        <TTSVoiceSelector engine={ttsEngine} voice={ttsVoice} onEngineChange={setTtsEngine} onVoiceChange={setTtsVoice} disabled={submitting} />

        {mode === 'video' && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-sm" style={{ color: 'var(--text-primary)' }}>
              <span>Âm thanh gốc / nhạc nền</span><span>{Math.round(bgVolume * 100)}%</span>
            </div>
            <input className="w-full" type="range" min="0" max="1" step="0.05" value={bgVolume}
              onChange={(event) => setBgVolume(Number(event.target.value))} disabled={submitting} />
          </div>
        )}

        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Chỉ xử lý video bạn sở hữu hoặc có quyền sử dụng. Playlist và livestream chưa được hỗ trợ.
        </p>
      </div>

      <button type="button" onClick={submit} disabled={submitting}
        className="w-full rounded-lg py-2.5 text-sm font-semibold text-white"
        style={{ background: submitting ? 'var(--bg-elevated)' : 'var(--accent)', color: submitting ? 'var(--text-muted)' : '#fff' }}>
        {submitting ? 'Đang tạo tác vụ...' : mode === 'online' ? 'Tạo bản dịch để xem trực tuyến' : 'Bắt đầu xử lý'}
      </button>

      {activeJob && (
        <ProgressCard jobId={activeJob.job_id} percent={activeJob.percent} message={activeJob.message}
          status={activeJob.status} audioOnly={audioOnly} logs={activeJob.logs}
          onCancel={() => jobStore.cancelJob(activeJob.job_id)}
          onDownload={() => jobStore.downloadJob(activeJob.job_id, audioOnly)}
          onLearn={() => navigate('/learn/' + activeJob.job_id)} />
      )}

      {mode === 'online' && activeJob?.status === 'completed' && submittedVideoId && activeJobId && (
        <YouTubeDubPlayer videoId={submittedVideoId} audioUrl={`/api/download/${activeJobId}`} />
      )}
    </div>
  )
}
