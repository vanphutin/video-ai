import { useState } from 'react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faCoins } from '@fortawesome/free-solid-svg-icons'
import { AiCostModal } from '../AiCostModal'

export function Header() {
  const [costOpen, setCostOpen] = useState(false)

  return (
    <>
      <header
        className="fixed top-0 left-0 right-0 z-50 flex h-16 items-center justify-between border-b px-4 sm:pl-20"
        style={{
          background: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)',
          borderColor: 'var(--border)',
          backdropFilter: 'blur(14px)',
          boxShadow: '0 10px 34px rgba(0,0,0,0.2)',
        }}
      >
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            VidLearn <span style={{ color: 'var(--accent)' }}>AI</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => setCostOpen(true)}
          className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
          style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
          title="AI cost and API keys"
        >
          <FontAwesomeIcon icon={faCoins} className="h-3.5 w-3.5" />
          AI cost
        </button>
      </header>

      <AiCostModal open={costOpen} onClose={() => setCostOpen(false)} />
    </>
  )
}
