import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import { useLearnStore } from '../../stores/learnStore'
import { Spinner } from '../ui/Spinner'
import { TerminalConsole } from '../ui/TerminalConsole'

interface LabTabProps { jobId: string }

export function LabTab({ jobId }: LabTabProps) {
  const { lab, loading, generateLab, evaluateLab, getHint } = useLearnStore()
  const labKey = jobId
  const labData = lab[labKey]
  const isLoading = loading[labKey]

  const [step, setStep] = useState(0)
  const [feedback, setFeedback] = useState<Record<number, { correct: boolean; text: string }>>({})
  const [hints, setHints] = useState<Record<number, string[]>>({})
  const [hintLevel, setHintLevel] = useState<Record<number, number>>({})
  const [attempts, setAttempts] = useState<Record<number, number>>({})
  const [evaluating, setEvaluating] = useState(false)
  const [fetchingHint, setFetchingHint] = useState(false)

  useEffect(() => {
    setStep(0)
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
        {currentStep.learning_objective && <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>{currentStep.learning_objective}</p>}
        <p className="whitespace-pre-wrap text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{currentStep.instruction}</p>

        <TerminalConsole
          initialPrompt={currentStep.learning_objective || 'Execute step objectives...'}
          placeholder="Enter command or answer..."
          onSubmit={async (val) => {
            const attemptCount = (attempts[step] ?? 0) + 1
            setEvaluating(true)
            try {
              const result = await evaluateLab({
                instruction: currentStep.instruction,
                expected_answer: currentStep.expected_answer,
                user_input: val,
                alternative_approaches: currentStep.alternative_approaches,
                attempt_count: attemptCount,
              })
              setAttempts((prev) => ({ ...prev, [step]: attemptCount }))
              const isCorrect = result.correct ?? result.passed ?? false
              const feedbackText = result.mentor_tip ? `${result.feedback}\n${result.mentor_tip}` : result.feedback
              
              setFeedback((prev) => ({
                ...prev,
                [step]: {
                  correct: isCorrect,
                  text: feedbackText,
                },
              }))
              
              return { correct: isCorrect, text: feedbackText }
            } catch (err) {
              toast.error('Lab evaluation failed')
              throw err
            } finally {
              setEvaluating(false)
            }
          }}
          disabled={evaluating}
          feedback={currentFeedback}
          hints={currentHints}
          showHintButton={true}
          onGetHint={() => handleHint(step)}
          isGettingHint={fetchingHint}
        />

        {currentFeedback?.correct && (
          <div className="flex justify-end pt-2">
            {step < labData.steps.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep((value) => value + 1)}
                className="rounded-lg px-4 py-2 text-xs font-bold text-white transition-all hover:brightness-110 active:scale-95"
                style={{ background: 'var(--green)' }}
              >
                Next step
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-lg bg-green-500/10 border border-green-500/20 px-3 py-1.5 text-xs font-bold text-green-400">
                🎉 Lab complete! Well done.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
