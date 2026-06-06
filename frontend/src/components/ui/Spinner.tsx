interface SpinnerProps { className?: string; size?: 'sm' | 'md' | 'lg' }

const sizes = { sm: 'h-4 w-4', md: 'h-6 w-6', lg: 'h-9 w-9' }

export function Spinner({ className = '', size = 'md' }: SpinnerProps) {
  return (
    <div
      role="status"
      aria-label="Đang tải"
      className={`animate-spin rounded-full border-2 ${sizes[size]} ${className}`}
      style={{ borderColor: 'var(--border)', borderTopColor: 'var(--accent)' }}
    />
  )
}
