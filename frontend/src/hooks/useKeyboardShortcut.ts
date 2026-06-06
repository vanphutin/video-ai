import { useEffect } from 'react'

export function useKeyboardShortcut(
  key: string,
  handler: (e: KeyboardEvent) => void,
  active: boolean = true,
): void {
  useEffect(() => {
    if (!active) return

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === key) {
        handler(e)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [key, handler, active])
}
