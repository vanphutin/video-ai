import { useEffect, useState } from 'react'
import { useLearnStore } from '../../stores/learnStore'
import { Spinner } from '../ui/Spinner'
import toast from 'react-hot-toast'

interface LabTabProps { jobId: string }

export function LabTab({ jobId }: LabTabProps) {
  const { lab, loading, generateLab, evaluateLab, getHint } = useLearnStore()
  const labKey = jobId
  const labData = lab[labKey]
  const isLoading = loading[labKey]

  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [feedback, setFeedback] = useState<Record<number, { correct: boolean; text: string }>>({})
  const [hints, setHints] = useState<Record<number, string[]>>({})
  const [hintLevel, setHintLevel] = useState<Record<number, number>>({})
  const [evaluating, setEvaluating] = useState(false)
  const [fetchingHint, setFetchingHint] = useState(false)

  useEffect(() => {
    if (!lab[labKey] && !loading[labKey]) {
      generateLab([jobId]).catch(() => toast.error('Lỗi tạo Lab'))
    }
  }, [jobId, lab, loading, generateLab, labKey])

  async function handleEval(si: number) {
    if (!labData) return
    const s = labData.steps[si]
    const ua = answers[si] ?? ''
    if (!ua.trim()) { toast.error('Vui lòng nhập câu trả lời'); return }
    setEvaluating(true)
    try {
      const r = await evaluateLab({ step_instruction: s.instruction, expected_answer: s.expected_answer, user_input: ua })
      setFeedback((p) => ({ ...p, [si]: { correct: r.correct, text: r.feedback } }))
    } catch { toast.error('Lỗi đánh giá') }
    finally { setEvaluating(false) }
  }

  async function handleHint(si: number) {
    if (!labData) return
    const s = labData.steps[si]
    const lv = hintLevel[si] ?? 0
    setFetchingHint(true)
    try {
      const r = await getHint({ step_instruction: s.instruction, current_hint_level: lv })
      setHints((p) => ({ ...p, [si]: [...(p[si] ?? []), r.hint] }))
      setHintLevel((p) => ({ ...p, [si]: lv + 1 }))
    } catch { toast.error('Lỗi lấy gợi ý') }
    finally { setFetchingHint(false) }
  }

  if (isLoading && !labData) {
    return (
      <div className="flex flex-col items-center py-14">
        <Spinner size="lg" />
        <p className="mt-3 text-sm" style={{ color: 'var(--text-muted)' }}>Đang tạo kịch bản Lab...</p>
      </div>
    )
  }
  if (!labData) return null

  const curStep = labData.steps[step]
  const curFeedback = feedback[step]
  const curHints = hints[step] ?? []

  const ta = { background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '0.5rem', color: 'var(--text-primary)', padding: '0.5rem 0.75rem', fontSize: '0.875rem', fontFamily: 'monospace', width: '100%', resize: 'vertical' as const }

  return (
    <div className="space-y-4">
      {/* Scenario header */}
      <div className="rounded-xl p-4" style={{ background: 'var(--accent-subtle)', border: '1px solid var(--accent)33' }}>
        <h3 className="font-semibold text-sm" style={{ color: 'var(--accent)' }}>{labData.scenario_title}</h3>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>{labData.scenario_description}</p>
      </div>

      {/* Step progress */}
      <div className="flex items-center gap-1.5">
        {labData.steps.map((_, i) => (
          <div key={i} className="h-1.5 flex-1 rounded-full transition-all"
            style={{ background: i < step ? 'var(--green)' : i === step ? 'var(--accent)' : 'var(--bg-elevated)' }} />
        ))}
        <span className="ml-2 text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>{step + 1}/{labData.steps.length}</span>
      </div>

      {/* Step */}
      <div className="rounded-xl p-4 space-y-3" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
        <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Bước {step + 1}</p>
        <p className="text-sm whitespace-pre-wrap" style={{ color: 'var(--text-primary)' }}>{curStep.instruction}</p>

        <textarea value={answers[step] ?? ''} rows={4} style={ta}
          onChange={(e) => setAnswers((p) => ({ ...p, [step]: e.target.value }))}
          disabled={!!curFeedback} placeholder="Nhập câu trả lời..." />

        {curHints.map((h, i) => (
          <div key={i} className="rounded-lg px-3 py-2 text-xs"
            style={{ background: 'var(--yellow-subtle)', color: 'var(--yellow)', border: '1px solid var(--yellow)33' }}>
            💡 Gợi ý {i + 1}: {h}
          </div>
        ))}

        {curFeedback ? (
          <div className="rounded-lg px-3 py-2 text-sm"
            style={{ background: curFeedback.correct ? 'var(--green-subtle)' : 'var(--red-subtle)', color: curFeedback.correct ? 'var(--green)' : 'var(--red)' }}>
            {curFeedback.correct ? '✓ Đúng rồi!' : '✗ Chưa đúng'} — {curFeedback.text}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {!curFeedback && (
            <>
              <button type="button" onClick={() => handleEval(step)} disabled={evaluating}
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                style={{ background: 'var(--accent)' }}>
                {evaluating ? 'Đang chấm...' : 'Nộp'}
              </button>
              <button type="button" onClick={() => handleHint(step)} disabled={fetchingHint}
                className="rounded-lg px-3 py-1.5 text-xs disabled:opacity-50"
                style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
                {fetchingHint ? 'Đang lấy gợi ý...' : 'Gợi ý'}
              </button>
            </>
          )}
          {curFeedback?.correct && step < labData.steps.length - 1 && (
            <button type="button" onClick={() => setStep((s) => s + 1)}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
              style={{ background: 'var(--green)' }}>
              Bước tiếp theo →
            </button>
          )}
          {curFeedback?.correct && step === labData.steps.length - 1 && (
            <span className="text-sm font-semibold" style={{ color: 'var(--green)' }}>🎉 Hoàn thành Lab!</span>
          )}
        </div>
      </div>
    </div>
  )
}
