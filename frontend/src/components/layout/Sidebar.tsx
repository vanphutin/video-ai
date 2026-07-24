import { Link, useLocation } from 'react-router-dom'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faHouse, faClockRotateLeft, faGear, faCloud } from '@fortawesome/free-solid-svg-icons'
import { faYoutube } from '@fortawesome/free-brands-svg-icons'
import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'
import { useJobStore } from '../../stores/jobStore'

interface NavItem {
  path: string
  label: string
  icon: IconDefinition
  showBadge?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { path: '/', label: 'Home', icon: faHouse },
  { path: '/drive', label: 'Drive', icon: faCloud },
  { path: '/youtube', label: 'YouTube', icon: faYoutube },
  { path: '/history', label: 'History', icon: faClockRotateLeft, showBadge: true },
  { path: '/settings', label: 'Settings', icon: faGear },
]

export function Sidebar() {
  const location = useLocation()
  const activeJobs = useJobStore((s) => s.activeJobs)
  const pendingCount = Object.values(activeJobs).filter(
    (j) => j.status === 'pending' || j.status === 'processing',
  ).length

  return (
    <>
      {/* Desktop sidebar */}
      <nav
        className="hidden sm:flex sm:flex-col sm:w-16 sm:fixed sm:inset-y-0 sm:left-0 sm:pt-16 sm:z-40 border-r"
        style={{
          background: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
          borderColor: 'var(--border)',
          backdropFilter: 'blur(14px)',
        }}
        aria-label="Main navigation"
      >
        <ul className="flex flex-col items-center gap-1 px-2 py-4">
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.path === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.path)
            return (
              <li key={item.path} className="w-full">
                <Link
                  to={item.path}
                  className="relative flex flex-col items-center rounded-lg px-2 py-3 text-xs transition-colors"
                  style={{
                    background: isActive ? 'var(--accent-subtle)' : 'transparent',
                    color: isActive ? 'var(--accent)' : 'var(--text-muted)',
                    boxShadow: isActive ? 'inset 3px 0 0 var(--accent)' : 'none',
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  onMouseEnter={(e) => {
                    if (!isActive) (e.currentTarget as HTMLElement).style.color = 'var(--text-primary)'
                  }}
                  onMouseLeave={(e) => {
                    if (!isActive) (e.currentTarget as HTMLElement).style.color = 'var(--text-muted)'
                  }}
                >
                  <FontAwesomeIcon icon={item.icon} className="h-5 w-5" />
                  <span className="mt-1 hidden xl:block">{item.label}</span>
                  {item.showBadge && pendingCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold text-white"
                      style={{ background: 'var(--accent)' }}>
                      {pendingCount}
                    </span>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* Mobile bottom tab bar */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 border-t sm:hidden"
        style={{
          background: 'color-mix(in srgb, var(--bg-surface) 94%, transparent)',
          borderColor: 'var(--border)',
          backdropFilter: 'blur(14px)',
        }}
        aria-label="Main navigation"
      >
        <ul className="flex items-center justify-around px-2 py-2">
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.path === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.path)
            return (
              <li key={item.path}>
                <Link
                  to={item.path}
                  className="relative flex flex-col items-center rounded-lg px-3 py-2 text-xs transition-colors"
                  style={{ color: isActive ? 'var(--accent)' : 'var(--text-muted)' }}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <FontAwesomeIcon icon={item.icon} className="h-5 w-5" />
                  <span className="mt-0.5">{item.label}</span>
                  {item.showBadge && pendingCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold text-white"
                      style={{ background: 'var(--accent)' }}>
                      {pendingCount}
                    </span>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </>
  )
}
