import { useState } from 'react'
import toast from 'react-hot-toast'
import { useLearnStore } from '../../stores/learnStore'
import { Spinner } from '../ui/Spinner'
import { TerminalConsole } from '../ui/TerminalConsole'

type Difficulty = 'basic' | 'medium' | 'advanced'
const DIFFS: Difficulty[] = ['basic', 'medium', 'advanced']
const DIFF_LABEL: Record<Difficulty, string> = { basic: 'Basic', medium: 'Medium', advanced: 'Advanced' }

interface PracticeTabProps { jobId: string }

export function PracticeTab({ jobId }: PracticeTabProps) {
  const { practice, loading, loadPractice, evaluatePractice } = useLearnStore()
  const [diff, setDiff] = useState<Difficulty>('medium')
  const [feedback, setFeedback] = useState<Record<number, { correct: boolean; text: string }>>({})
  const [evaluating, setEvaluating] = useState<Record<number, boolean>>({})
  const [hints, setHints] = useState<Record<number, boolean>>({})

  const key = `${jobId}_${diff}`
  const tasks = practice[key]
  const isLoading = loading[key]

  async function changeDiff(difficultySelected: Difficulty) {
    setDiff(difficultySelected); setFeedback({}); setHints({})
    if (!practice[`${jobId}_${difficultySelected}`]) {
      try { await loadPractice(jobId, difficultySelected) } catch { toast.error('Could not load practice tasks') }
    }
  }


  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {DIFFS.map((d) => (
          <button key={d} type="button" onClick={() => changeDiff(d)} className="rounded-lg px-3 py-1.5 text-sm font-medium transition-all hover:scale-[1.02] active:scale-95" style={{ background: diff === d ? 'var(--accent)' : 'var(--bg-elevated)', color: diff === d ? '#fff' : 'var(--text-muted)', border: `1px solid ${diff === d ? 'var(--accent)' : 'var(--border)'}` }}>
            {DIFF_LABEL[d]}
          </button>
        ))}
      </div>

      {!tasks && !isLoading && (
        <button type="button" onClick={() => changeDiff(diff)} className="rounded-lg px-4 py-2 text-sm font-semibold text-white transition-all hover:brightness-110 active:scale-95" style={{ background: 'var(--accent)' }}>
          Load practice
        </button>
      )}

      {isLoading && <div className="flex justify-center py-10"><Spinner /></div>}

      {tasks?.map((task, idx) => (
        <div key={idx} className="space-y-3 rounded-xl p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <p className="whitespace-pre-wrap text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{task.instruction}</p>

          <TerminalConsole
            initialPrompt="Initialize Practice Lab Session..."
            placeholder="Type your response/code and hit enter..."
            onSubmit={async (val) => {
              setEvaluating((p) => ({ ...p, [idx]: true }))
              try {
                const r = await evaluatePractice({
                  question: task.instruction,
                  expected_answer: task.expected_answer,
                  user_input: val,
                })
                const isCorrect = r.correct ?? r.passed ?? false
                setFeedback((p) => ({ ...p, [idx]: { correct: isCorrect, text: r.feedback } }))
                return { correct: isCorrect, text: r.feedback }
              } catch (err) {
                toast.error('Evaluation failed')
                throw err
              } finally {
                setEvaluating((p) => ({ ...p, [idx]: false }))
              }
            }}
            disabled={evaluating[idx]}
            feedback={feedback[idx]}
            hints={hints[idx] ? [task.hint] : []}
            showHintButton={true}
            onGetHint={() => setHints((p) => ({ ...p, [idx]: !p[idx] }))}
          />
        </div>
      ))}
    </div>
  )
}
