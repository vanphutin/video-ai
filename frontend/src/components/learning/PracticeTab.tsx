import { useState } from 'react'
import { useLearnStore } from '../../stores/learnStore'
import { Spinner } from '../ui/Spinner'
import toast from 'react-hot-toast'

type Difficulty = 'basic' | 'medium' | 'advanced'
const DIFFS: Difficulty[] = ['basic', 'medium', 'advanced']
const DIFF_LABEL: Record<Difficulty, string> = { basic: 'Cơ bản', medium: 'Trung bình', advanced: 'Nâng cao' }

interface PracticeTabProps { jobId: string }

export function PracticeTab({ jobId }: PracticeTabProps) {
  const { practice, loading, loadPractice, evaluatePractice } = useLearnStore()
  const [diff, setDiff] = useState<Difficulty>('medium')
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [feedback, setFeedback] = useState<Record<number, { correct: boolean; text: string }>>({})
  const [evaluating, setEvaluating] = useState<Record<number, boolean>>({})
  const [hints, setHints] = useState<Record<number, boolean>>({})

  const key = `${jobId}_${diff}`
  const tasks = practice[key]
  const isLoading = loading[key]

  async function changeDiff(d: Difficulty) {
    setDiff(d); setAnswers({}); setFeedback({}); setHints({})
    if (!practice[`${jobId}_${d}`]) {
      try { await loadPractice(jobId, d) } catch { toast.error('Lỗi tải bài thực hành') }
    }
  }

  async function handleSubmit(idx: number, task: { instruction: string; expected_answer: string }) {
    const ua = answers[idx] ?? ''
    if (!ua.trim()) { toast.error('Vui lòng nhập câu trả lời'); return }
    setEvaluating((p) => ({ ...p, [idx]: true }))
    try {
      const r = await evaluatePractice({ question: task.instruction, expected_answer: task.expected_answer, user_input: ua })
      setFeedback((p) => ({ ...p, [idx]: { correct: r.correct, text: r.feedback } }))
    } catch { toast.error('Lỗi đánh giá') }
    finally { setEvaluating((p) => ({ ...p, [idx]: false })) }
  }

  const ta = { background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '0.5rem', color: 'var(--text-primary)', padding: '0.5rem 0.75rem', fontSize: '0.875rem', fontFamily: 'monospace', width: '100%', resize: 'vertical' as const }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {DIFFS.map((d) => (
          <button key={d} type="button" onClick={() => changeDiff(d)}
            className="rounded-lg px-3 py-1.5 text-sm font-medium transition-all"
            style={{ background: diff === d ? 'var(--accent)' : 'var(--bg-elevated)', color: diff === d ? '#fff' : 'var(--text-muted)', border: `1px solid ${diff === d ? 'var(--accent)' : 'var(--border)'}` }}>
            {DIFF_LABEL[d]}
          </button>
        ))}
      </div>

      {!tasks && !isLoading && (
        <button type="button" onClick={() => changeDiff(diff)}
          className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ background: 'var(--accent)' }}>
          Tải bài thực hành
        </button>
      )}

      {isLoading && <div className="flex justify-center py-10"><Spinner /></div>}

      {tasks?.map((task, idx) => (
        <div key={idx} className="rounded-xl p-4 space-y-3"
          style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <p className="text-sm whitespace-pre-wrap" style={{ color: 'var(--text-primary)', fontFamily: 'monospace' }}>{task.instruction}</p>

          <textarea value={answers[idx] ?? ''} rows={3} style={ta}
            onChange={(e) => setAnswers((p) => ({ ...p, [idx]: e.target.value }))}
            disabled={!!feedback[idx]} placeholder="Nhập câu trả lời..." />

          {hints[idx] && (
            <div className="rounded-lg px-3 py-2 text-xs"
              style={{ background: 'var(--yellow-subtle)', color: 'var(--yellow)', border: '1px solid var(--yellow)33' }}>
              💡 {task.hint}
            </div>
          )}

          {feedback[idx] ? (
            <div className="rounded-lg px-3 py-2 text-sm"
              style={{ background: feedback[idx].correct ? 'var(--green-subtle)' : 'var(--red-subtle)', color: feedback[idx].correct ? 'var(--green)' : 'var(--red)' }}>
              {feedback[idx].correct ? '✓ Chính xác!' : '✗ Chưa đúng'} — {feedback[idx].text}
            </div>
          ) : (
            <div className="flex gap-2">
              <button type="button" onClick={() => handleSubmit(idx, task)} disabled={evaluating[idx]}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                style={{ background: 'var(--accent)' }}>
                {evaluating[idx] ? 'Đang chấm...' : 'Nộp'}
              </button>
              <button type="button" onClick={() => setHints((p) => ({ ...p, [idx]: !p[idx] }))}
                className="rounded-lg px-3 py-1.5 text-xs"
                style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
                {hints[idx] ? 'Ẩn gợi ý' : 'Gợi ý'}
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
