import React, { useState } from 'react'

interface TooltipProps { title: string; children: React.ReactNode }

export function Tooltip({ title, children }: TooltipProps) {
  const [visible, setVisible] = useState(false)
  return (
    <span
      className="relative inline-block"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
    >
      {children}
      {visible && (
        <span
          className="absolute bottom-full left-1/2 z-50 mb-1 -translate-x-1/2 whitespace-nowrap rounded-md px-2 py-1 text-xs shadow-lg pointer-events-none"
          style={{ background: 'var(--bg-elevated)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
        >
          {title}
        </span>
      )}
    </span>
  )
}
