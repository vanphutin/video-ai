import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useLearnStore } from '../../stores/learnStore'
import { Spinner } from '../ui/Spinner'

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
  const [attempts, setAttempts] = useState<Record<number, number>>({})
  const [evaluating, setEvaluating] = useState(false)
  const [fetchingHint, setFetchingHint] = useState(false)

  useEffect(() => {
    setStep(0)
    setAnswers({})
    setFeedback({})
    setHints({})
    setHintLevel({})
    setAttempts({})
    setEvaluating(false)
    setFetchingHint(false)
  }, [jobId])

  useEffect(() => {
    if (!lab[labKey] && !loading[labKey]) {
      generateLab([jobId]).catch(() => toast.error('Could not generate lab'))
    }
  }, [jobId, lab, loading, generateLab, labKey])

  async function handleEval(si: number) {
    if (!labData) return
    const current = labData.steps[si]
    const userAnswer = answers[si] ?? ''
    if (!userAnswer.trim()) {
      toast.error('Enter an answer first')
      return
    }

    const attemptCount = (attempts[si] ?? 0) + 1
    setEvaluating(true)
    try {
      const result = await evaluateLab({
        instruction: current.instruction,
        expected_answer: current.expected_answer,
        user_input: userAnswer,
        alternative_approaches: current.alternative_approaches,
        attempt_count: attemptCount,
      })
      setAttempts((prev) => ({ ...prev, [si]: attemptCount }))
      setFeedback((prev) => ({
        ...prev,
        [si]: {
          correct: result.correct ?? result.passed ?? false,
          text: result.mentor_tip ? `${result.feedback}\n${result.mentor_tip}` : result.feedback,
        },
      }))
    } catch {
      toast.error('Lab evaluation failed')
    } finally {
      setEvaluating(false)
    }
  }

  async function handleHint(si: number) {
    if (!labData) return
    const current = labData.steps[si]
    const currentLevel = hintLevel[si] ?? 0
    const attemptCount = Math.max(attempts[si] ?? 0, currentLevel + 1)

    setFetchingHint(true)
    try {
      const result = await getHint({
        instruction: current.instruction,
        expected_answer: current.expected_answer,
        hint: current.hint,
        attempt_count: attemptCount,
      })
      setHints((prev) => ({ ...prev, [si]: [...(prev[si] ?? []), result.hint] }))
      setHintLevel((prev) => ({ ...prev, [si]: currentLevel + 1 }))
    } catch {
      toast.error('Could not get a hint')
    } finally {
      setFetchingHint(false)
    }
  }

  if (isLoading && !labData) {
    return (
      <div className="flex flex-col items-center py-14">
        <Spinner size="lg" />
        <p className="mt-3 text-sm" style={{ color: 'var(--text-muted)' }}>Generating lab scenario...</p>
      </div>
    )
  }

  if (!labData) return null

  const currentStep = labData.steps[step]
  const currentFeedback = feedback[step]
  const currentHints = hints[step] ?? []
  const labTitle = labData.title ?? labData.scenario_title ?? 'Scenario lab'
  const labScenario = labData.scenario ?? labData.scenario_description ?? ''

  const textareaStyle = {
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: '0.5rem',
    color: 'var(--text-primary)',
    padding: '0.5rem 0.75rem',
    fontSize: '0.875rem',
    fontFamily: 'monospace',
    width: '100%',
    resize: 'vertical' as const,
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl p-4" style={{ background: 'var(--accent-subtle)', border: '1px solid var(--accent)33' }}>
        <h3 className="text-sm font-semibold" style={{ color: 'var(--accent)' }}>{labTitle}</h3>
        {labScenario && <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>{labScenario}</p>}
      </div>

      <div className="flex items-center gap-1.5">
        {labData.steps.map((_, index) => (
          <div key={index} className="h-1.5 flex-1 rounded-full" style={{ background: index < step ? 'var(--green)' : index === step ? 'var(--accent)' : 'var(--bg-elevated)' }} />
        ))}
        <span className="ml-2 shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>{step + 1}/{labData.steps.length}</span>
      </div>

      <div className="space-y-3 rounded-xl p-4" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
        <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Step {step + 1}</p>
        {currentStep.title && <h4 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{currentStep.title}</h4>}
        {currentStep.learning_objective && <p className="text-xs" style={{ color: 'var(--text-muted)' }}>{currentStep.learning_objective}</p>}
        <p className="whitespace-pre-wrap text-sm" style={{ color: 'var(--text-primary)' }}>{currentStep.instruction}</p>

        <textarea value={answers[step] ?? ''} rows={4} style={textareaStyle} onChange={(event) => setAnswers((prev) => ({ ...prev, [step]: event.target.value }))} disabled={!!currentFeedback} placeholder="Enter your answer..." />

        {currentHints.map((hint, index) => (
          <div key={index} className="rounded-lg px-3 py-2 text-xs" style={{ background: 'var(--yellow-subtle)', color: 'var(--yellow)', border: '1px solid var(--yellow)33' }}>
            Hint {index + 1}: {hint}
          </div>
        ))}

        {currentFeedback ? (
          <div className="rounded-lg px-3 py-2 text-sm" style={{ background: currentFeedback.correct ? 'var(--green-subtle)' : 'var(--red-subtle)', color: currentFeedback.correct ? 'var(--green)' : 'var(--red)' }}>
            <span>{currentFeedback.correct ? 'Correct' : 'Not quite'}</span>
            <p className="mt-1 whitespace-pre-wrap">{currentFeedback.text}</p>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {!currentFeedback && (
            <>
              <button type="button" onClick={() => handleEval(step)} disabled={evaluating} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" style={{ background: 'var(--accent)' }}>
                {evaluating ? 'Checking...' : 'Submit'}
              </button>
              <button type="button" onClick={() => handleHint(step)} disabled={fetchingHint} className="rounded-lg px-3 py-1.5 text-xs disabled:opacity-50" style={{ background: 'var(--bg-elevated)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
                {fetchingHint ? 'Getting hint...' : 'Hint'}
              </button>
            </>
          )}
          {currentFeedback?.correct && step < labData.steps.length - 1 && (
            <button type="button" onClick={() => setStep((value) => value + 1)} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white" style={{ background: 'var(--green)' }}>
              Next step
            </button>
          )}
          {currentFeedback?.correct && step === labData.steps.length - 1 && (
            <span className="text-sm font-semibold" style={{ color: 'var(--green)' }}>Lab complete</span>
          )}
        </div>
      </div>
    </div>
  )
}
