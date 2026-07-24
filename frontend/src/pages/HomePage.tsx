import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { FileDropZone } from '../components/FileDropZone'
import { TTSVoiceSelector } from '../components/TTSVoiceSelector'
import { ProgressCard } from '../components/ProgressCard'
import { QueuePanel } from '../components/QueuePanel'
import { Modal } from '../components/ui/Modal'
import { ConfirmJobModal } from '../components/ConfirmJobModal'
import { useJobStore } from '../stores/jobStore'
import { useQueueStore } from '../stores/queueStore'
import { uploadFiles } from '../api/upload'
import { validateUploadForm } from '../utils/validators'
import { getEngineLabel, getVoiceLabel } from '../utils/voices'
import type { TTSEngine } from '../types'

export function HomePage() {
  const navigate = useNavigate()
  const jobStore = useJobStore()
  const queueStore = useQueueStore()

  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [srtFile, setSrtFile] = useState<File | null>(null)
  const [audioOnly, setAudioOnly] = useState(false)
  const [ttsEngine, setTtsEngine] = useState<TTSEngine>('edge')
  const [ttsVoice, setTtsVoice] = useState<string | null>('vi-VN-HoaiMyNeural')
  const [bgVolume, setBgVolume] = useState<number>(0.0)
  const [submitting, setSubmitting] = useState(false)
  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmMode, setConfirmMode] = useState<'start' | 'queue'>('start')
  const [changeVoiceOpen, setChangeVoiceOpen] = useState(false)
  const [cvEngine, setCvEngine] = useState<TTSEngine>('edge')
  const [cvVoice, setCvVoice] = useState<string | null>(null)

  function validate() {
    const errors = validateUploadForm(videoFile, srtFile, audioOnly, ttsEngine)
    if (errors.length > 0) { errors.forEach((e) => toast.error(e)); return false }
    return true
  }

  function handleProcessClick() {
    if (!validate()) return
    setConfirmMode('start')
    setConfirmOpen(true)
  }

  function handleAddToQueueClick() {
    if (!validate()) return
    setConfirmMode('queue')
    setConfirmOpen(true)
  }

  async function handleConfirm() {
    setConfirmOpen(false)

    if (confirmMode === 'queue') {
      if (!srtFile) return
      queueStore.addToQueue({
        name: srtFile.name,
        type: 'upload',
        audioOnly,
        ttsEngine,
        ttsVoice,
        bgVolume,
        fileData: { videoFile, srtFile },
      })
      toast.success('Đã thêm vào hàng đợi!')
      return
    }

    setSubmitting(true)
    try {
      const res = await uploadFiles({ video: videoFile ?? undefined, srt: srtFile!, audioOnly, ttsEngine, ttsVoice, bgVolume })
      jobStore.startJob(res.job_id)
      jobStore.subscribeSSE(res.job_id)
      setActiveJobId(res.job_id)
      toast.success('Đã tải lên thành công!')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi tải lên')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleChangeVoiceConfirm() {
    if (!activeJobId) return
    try {
      await jobStore.changeVoice(activeJobId, { tts_engine: cvEngine, tts_voice: cvVoice })
      toast.success('Đã đổi giọng đọc')
      setChangeVoiceOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi đổi giọng')
    }
  }

  const activeJob = activeJobId ? jobStore.activeJobs[activeJobId] : null
  const labelStyle: React.CSSProperties = { color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }
  const sectionStyle = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1rem' }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>Tải lên & Xử lý</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>Tải lên video và phụ đề SRT để bắt đầu lồng tiếng AI.</p>
      </div>

      {/* File inputs */}
      <div className="grid gap-3 sm:grid-cols-2">
        {!audioOnly && (
          <div>
            <p className="mb-1.5" style={labelStyle}>Video</p>
            <FileDropZone accept={['video/*']} label="Chọn video" file={videoFile} onFile={setVideoFile} onClear={() => setVideoFile(null)} disabled={submitting} />
          </div>
        )}
        <div className={audioOnly ? 'sm:col-span-2' : ''}>
          <p className="mb-1.5" style={labelStyle}>Phụ đề SRT</p>
          <FileDropZone accept={['.srt']} label="Chọn file .srt" file={srtFile} onFile={setSrtFile} onClear={() => setSrtFile(null)} disabled={submitting} />
        </div>
      </div>

      {/* Options */}
      <div style={sectionStyle} className="space-y-4">
        <label className="flex items-center gap-3 cursor-pointer">
          <input type="checkbox" checked={audioOnly} onChange={(e) => setAudioOnly(e.target.checked)}
            disabled={submitting} className="h-4 w-4 rounded" style={{ accentColor: 'var(--accent)' }} />
          <span className="text-sm" style={{ color: 'var(--text-primary)' }}>
            Chỉ Audio <span className="ml-1 text-xs" style={{ color: 'var(--text-muted)' }}>(nhanh hơn)</span>
          </span>
        </label>
        <TTSVoiceSelector engine={ttsEngine} voice={ttsVoice} onEngineChange={setTtsEngine} onVoiceChange={setTtsVoice} disabled={submitting} />
        {!audioOnly && (
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between items-center text-sm">
              <span className="font-medium" style={{ color: 'var(--text-primary)' }}>Âm lượng gốc / Nhạc nền</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ background: 'var(--bg-elevated)', color: 'var(--accent)' }}>
                {Math.round(bgVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={bgVolume}
              onChange={(e) => setBgVolume(parseFloat(e.target.value))}
              disabled={submitting}
              className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slider"
              style={{
                background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${bgVolume * 100}%, var(--bg-elevated) ${bgVolume * 100}%, var(--bg-elevated) 100%)`,
                outline: 'none',
              }}
            />
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {bgVolume === 0 ? 'Tắt hoàn toàn âm thanh gốc (chỉ giữ giọng thuyết minh mới)' : `Giữ lại âm thanh gốc ở mức ${Math.round(bgVolume * 100)}% và trộn cùng giọng thuyết minh.`}
            </p>
          </div>
        )}
      </div>

      {/* Action buttons */}
      <div className="flex gap-2">
        <button type="button" onClick={handleProcessClick} disabled={submitting}
          className="flex-1 rounded-lg py-2.5 text-sm font-semibold text-white transition-all"
          style={{ background: submitting ? 'var(--bg-elevated)' : 'var(--accent)', color: submitting ? 'var(--text-muted)' : '#fff' }}>
          {submitting ? 'Đang tải lên...' : '🚀 Bắt đầu xử lý'}
        </button>
        <button type="button" onClick={handleAddToQueueClick} disabled={submitting}
          className="rounded-lg px-4 py-2.5 text-sm font-semibold transition-all"
          style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
          title="Thêm vào hàng đợi">
          📋 Hàng đợi
        </button>
      </div>

      {/* Queue panel */}
      <QueuePanel />

      {/* Progress */}
      {activeJob && (
        <ProgressCard
          jobId={activeJob.job_id}
          percent={activeJob.percent}
          message={activeJob.message}
          status={activeJob.status}
          audioOnly={audioOnly}
          logs={activeJob.logs}
          onCancel={() => jobStore.cancelJob(activeJob.job_id)}
          onDownload={() => jobStore.downloadJob(activeJob.job_id, audioOnly)}
          onLearn={() => navigate('/learn/' + activeJob.job_id)}
          onChangeVoice={() => { setCvEngine(ttsEngine); setCvVoice(ttsVoice); setChangeVoiceOpen(true) }}
        />
      )}

      {/* Confirm modal */}
      <ConfirmJobModal
        open={confirmOpen}
        items={[
          { icon: 'fas fa-video', label: 'Video', value: audioOnly ? '(Chỉ Audio)' : (videoFile?.name ?? '—') },
          { icon: 'fas fa-file-lines', label: 'Phụ đề SRT', value: srtFile?.name ?? '—' },
          { icon: 'fas fa-sliders', label: 'Chế độ', value: audioOnly ? 'Chỉ Audio' : 'Video + Audio' },
          { icon: 'fas fa-volume-up', label: 'Âm lượng nền', value: audioOnly ? 'N/A' : (bgVolume === 0 ? 'Tắt tiếng gốc' : `${Math.round(bgVolume * 100)}%`) },
          { icon: 'fas fa-microphone', label: 'TTS Engine', value: getEngineLabel(ttsEngine), highlight: true },
          { icon: 'fas fa-comment-dots', label: 'Giọng đọc', value: getVoiceLabel(ttsVoice), highlight: true },
        ]}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmOpen(false)}
      />

      {/* Change Voice modal */}
      <Modal open={changeVoiceOpen} onClose={() => setChangeVoiceOpen(false)} title="Đổi giọng đọc" size="md">
        <div className="space-y-4">
          <TTSVoiceSelector engine={cvEngine} voice={cvVoice} onEngineChange={setCvEngine} onVoiceChange={setCvVoice} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setChangeVoiceOpen(false)}
              className="rounded-lg px-4 py-2 text-sm"
              style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>Hủy</button>
            <button type="button" onClick={handleChangeVoiceConfirm}
              className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ background: 'var(--accent)' }}>Áp dụng</button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
