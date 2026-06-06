export function Header() {
  return (
    <header
      className="fixed top-0 left-0 right-0 z-50 flex h-16 items-center px-4 sm:pl-20 border-b"
      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
    >
      <div className="flex items-center gap-2">
        <span className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
          VidLearn <span style={{ color: 'var(--accent)' }}>AI</span>
        </span>
      </div>
    </header>
  )
}
