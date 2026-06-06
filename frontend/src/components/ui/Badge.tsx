interface BadgeProps { count: number; className?: string }

export function Badge({ count, className = '' }: BadgeProps) {
  if (count <= 0) return null
  return (
    <span
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${className}`}
      style={{ background: 'var(--accent)' }}
    >
      {count > 99 ? '99+' : count}
    </span>
  )
}
