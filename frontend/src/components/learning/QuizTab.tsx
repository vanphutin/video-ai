import { useState } from 'react'
import { useLearnStore } from '../../stores/learnStore'
import { Spinner } from '../ui/Spinner'
import toast from 'react-hot-toast'

type Difficulty = 'basic' | 'medium' | 'advanced'
const DIFFS: Difficulty[] = ['basic', 'medium', 'advanced']
const DIFF_LABEL: Record<Difficulty, string> = { basic: 'Cơ bản', medium: 'Trung bình', advanced: 'Nâng cao' }

interface QuizTabProps { jobId: string }

export function QuizTab({ jobId }: QuizTabProps) {
  const { quiz, loading, loadQuiz } = useLearnStore()
  const [diff, setDiff] = useState<Difficulty>('medium')
  const [answers, setAnswers] = useState<Record<number, number>>({})
  const [submitted, setSubmitted] = useState(false)

  const key = `${jobId}_${diff}`
  const questions = quiz[key]
  const isLoading = loading[key]

  async function changeDiff(d: Difficulty) {
    setDiff(d); setAnswers({}); setSubmitted(false)
    if (!quiz[`${jobId}_${d}`]) {
      try { await loadQuiz(jobId, d) } catch { toast.error('Lỗi tải quiz') }
    }
  }

  const score = submitted ? questions?.filter((q, i) => answers[i] === q.correct_index).length ?? 0 : 0

  const S = { background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1rem' }

  return (
    <div className="space-y-4">
      {/* Difficulty */}
      <div className="flex gap-2">
        {DIFFS.map((d) => (
          <button key={d} type="button" onClick={() => changeDiff(d)}
            className="rounded-lg px-3 py-1.5 text-sm font-medium transition-all"
            style={{
              background: diff === d ? 'var(--accent)' : 'var(--bg-elevated)',
              color: diff === d ? '#fff' : 'var(--text-muted)',
              border: `1px solid ${diff === d ? 'var(--accent)' : 'var(--border)'}`,
            }}>
            {DIFF_LABEL[d]}
          </button>
        ))}
      </div>

      {!questions && !isLoading && (
        <button type="button" onClick={() => changeDiff(diff)}
          className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ background: 'var(--accent)' }}>
          Tải Quiz
        </button>
      )}

      {isLoading && <div className="flex justify-center py-10"><Spinner /></div>}

      {questions && questions.length > 0 && (
        <>
          {submitted && (
            <div className="rounded-lg px-4 py-3 text-sm font-semibold"
              style={{ background: 'var(--accent-subtle)', color: 'var(--accent)', border: '1px solid var(--accent)33' }}>
              Điểm: {score} / {questions.length}
            </div>
          )}

          <div className="space-y-4">
            {questions.map((q, qi) => (
              <div key={qi} style={S}>
                <p className="text-sm font-medium mb-3" style={{ color: 'var(--text-primary)' }}>{qi + 1}. {q.question}</p>
                <div className="space-y-2">
                  {q.options.map((opt, oi) => {
                    const selected = answers[qi] === oi
                    const correct = oi === q.correct_index
                    let bg = 'var(--bg-elevated)', color = 'var(--text-secondary)', border = 'var(--border)'
                    if (submitted) {
                      if (correct) { bg = 'var(--green-subtle)'; color = 'var(--green)'; border = 'var(--green)' }
                      else if (selected) { bg = 'var(--red-subtle)'; color = 'var(--red)'; border = 'var(--red)' }
                    } else if (selected) { bg = 'var(--accent-subtle)'; color = 'var(--accent)'; border = 'var(--accent)' }
                    return (
                      <label key={oi} className="flex items-center gap-3 rounded-lg px-3 py-2.5 cursor-pointer transition-all"
                        style={{ background: bg, color, border: `1px solid ${border}33` }}>
                        <input type="radio" name={`q-${qi}`} value={oi} checked={selected} disabled={submitted}
                          onChange={() => setAnswers((p) => ({ ...p, [qi]: oi }))}
                          style={{ accentColor: 'var(--accent)' }} />
                        <span className="text-sm">{opt}</span>
                      </label>
                    )
                  })}
                </div>
                {submitted && <p className="mt-2 text-xs" style={{ color: 'var(--text-muted)' }}>{q.explanation}</p>}
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            {!submitted ? (
              <button type="button" onClick={() => setSubmitted(true)}
                disabled={Object.keys(answers).length < questions.length}
                className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                style={{ background: 'var(--accent)' }}>
                Nộp bài
              </button>
            ) : (
              <button type="button" onClick={() => { setAnswers({}); setSubmitted(false) }}
                className="rounded-lg px-4 py-2 text-sm"
                style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>
                Làm lại
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
