import React, { useState, useRef, useEffect } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faTerminal, faCircle } from '@fortawesome/free-solid-svg-icons'
import { ConfettiCanvas } from './ConfettiCanvas'

interface TerminalConsoleProps {
  initialPrompt?: string
  placeholder?: string
  onSubmit: (val: string) => Promise<{ correct: boolean; text: string }>
  disabled?: boolean
  feedback?: { correct: boolean; text: string } | null
  hints?: string[]
  showHintButton?: boolean
  onGetHint?: () => void
  isGettingHint?: boolean
}

export function TerminalConsole({
  initialPrompt = 'Type command or answer below...',
  placeholder = 'Enter your answer here...',
  onSubmit,
  disabled,
  feedback,
  hints = [],
  showHintButton,
  onGetHint,
  isGettingHint,
}: TerminalConsoleProps) {
  const [inputValue, setInputValue] = useState('')
  const [consoleLines, setConsoleLines] = useState<Array<{ type: 'input' | 'system' | 'error' | 'success' | 'info'; text: string }>>([
    { type: 'info', text: 'Interactive Dev Console v1.0.0 init...' },
    { type: 'info', text: initialPrompt },
  ])
  const [evaluating, setEvaluating] = useState(false)
  const [showConfetti, setShowConfetti] = useState(false)
  const terminalEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [consoleLines])

  // Sync external feedback if provided directly
  useEffect(() => {
    if (feedback) {
      if (feedback.correct) {
        setConsoleLines((prev) => [
          ...prev,
          { type: 'success', text: `[SUCCESS] Evaluation passed! Correct answer.` },
          { type: 'info', text: feedback.text },
        ])
        setShowConfetti(true)
        // Auto reset confetti after 3.5s
        const timer = setTimeout(() => setShowConfetti(false), 3500)
        return () => clearTimeout(timer)
      } else {
        setConsoleLines((prev) => [
          ...prev,
          { type: 'error', text: `[FAIL] Not quite. Please try again.` },
          { type: 'info', text: feedback.text },
        ])
      }
    }
  }, [feedback])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!inputValue.trim() || evaluating || disabled || feedback?.correct) return

    const entered = inputValue
    setConsoleLines((prev) => [
      ...prev,
      { type: 'input', text: entered },
      { type: 'system', text: `Evaluating command: ${entered}...` },
    ])
    setInputValue('')
    setEvaluating(true)

    try {
      const res = await onSubmit(entered)
      if (res.correct) {
        // Confetti triggers on feedback sync
      }
    } catch {
      setConsoleLines((prev) => [
        ...prev,
        { type: 'error', text: '[ERROR] Evaluation service timed out or failed.' },
      ])
    } finally {
      setEvaluating(false)
    }
  }

  return (
    <div className="relative overflow-hidden rounded-xl border border-neutral-800 bg-[#07090e] font-mono text-xs text-neutral-300 shadow-2xl transition-all">
      <ConfettiCanvas active={showConfetti} />
      
      {/* Terminal Title Bar */}
      <div className="flex items-center justify-between border-b border-neutral-900 bg-neutral-900/60 px-4 py-2">
        <div className="flex items-center gap-1.5">
          <FontAwesomeIcon icon={faCircle} className="text-red-500/70" style={{ fontSize: '7px' }} />
          <FontAwesomeIcon icon={faCircle} className="text-yellow-500/70" style={{ fontSize: '7px' }} />
          <FontAwesomeIcon icon={faCircle} className="text-green-500/70" style={{ fontSize: '7px' }} />
          <span className="ml-2 text-neutral-500 font-bold select-none">bash - lab-session.sh</span>
        </div>
        <div className="flex items-center gap-2">
          <FontAwesomeIcon icon={faTerminal} className="text-neutral-600" />
        </div>
      </div>

      {/* Terminal Output Screen */}
      <div className="h-64 overflow-y-auto p-4 space-y-2">
        {consoleLines.map((line, idx) => (
          <div key={idx} className="whitespace-pre-wrap leading-relaxed">
            {line.type === 'input' && (
              <span className="text-emerald-500 font-semibold">guest@vid-sub-ai:~$ {line.text}</span>
            )}
            {line.type === 'system' && (
              <span className="text-blue-400">{line.text}</span>
            )}
            {line.type === 'info' && (
              <span className="text-neutral-400">{line.text}</span>
            )}
            {line.type === 'error' && (
              <span className="text-rose-400 font-semibold">{line.text}</span>
            )}
            {line.type === 'success' && (
              <span className="text-green-400 font-semibold">{line.text}</span>
            )}
          </div>
        ))}
        {evaluating && (
          <div className="flex items-center gap-2 text-blue-400 animate-pulse">
            <span>Checking...</span>
            <span className="h-2 w-2 rounded-full bg-blue-400 animate-ping" />
          </div>
        )}
        <div ref={terminalEndRef} />
      </div>

      {/* Terminal Inputs / Buttons */}
      <form onSubmit={handleSubmit} className="border-t border-neutral-900 bg-neutral-900/40 p-3 flex gap-2">
        <div className="flex-1 flex items-center gap-1.5 bg-black/40 border border-neutral-800 rounded-lg px-2.5 py-1.5">
          <span className="text-emerald-500 select-none font-semibold">guest@vid-sub-ai:~$</span>
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            disabled={evaluating || disabled || !!feedback?.correct}
            className="flex-1 bg-transparent border-0 outline-none text-neutral-200 placeholder-neutral-600 focus:ring-0"
            placeholder={feedback?.correct ? 'Session completed' : placeholder}
          />
        </div>
        
        <div className="flex gap-2">
          {!feedback?.correct && (
            <button
              type="submit"
              disabled={evaluating || disabled || !inputValue.trim()}
              className="bg-accent hover:bg-accent-hover text-white px-3 py-1.5 rounded-lg font-semibold disabled:opacity-40 select-none flex items-center justify-center gap-1.5"
              style={{ background: 'var(--accent)' }}
            >
              {evaluating ? 'Running...' : 'Execute'}
            </button>
          )}
          {showHintButton && !feedback?.correct && onGetHint && (
            <button
              type="button"
              onClick={onGetHint}
              disabled={isGettingHint}
              className="border border-neutral-800 bg-neutral-900 hover:bg-neutral-850 text-neutral-400 px-3 py-1.5 rounded-lg"
            >
              {isGettingHint ? 'Reading hint...' : 'Hint'}
            </button>
          )}
        </div>
      </form>

      {/* Hints display inside Console container */}
      {hints.length > 0 && (
        <div className="border-t border-neutral-900/80 bg-neutral-950/80 px-4 py-2 space-y-1 text-neutral-400 text-[11px] leading-relaxed">
          {hints.map((hint, index) => (
            <div key={index} className="flex gap-1.5 items-start">
              <span className="text-yellow-500 font-semibold">💡 Hint {index + 1}:</span>
              <span>{hint}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
