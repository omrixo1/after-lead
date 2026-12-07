import { useEffect, useState } from 'react'

/**
 * Current time, refreshed every `intervalMs` while the tab is visible (paused when hidden, refreshed on return).
 * Keep it in the smallest leaf possible: every tick re-renders the caller.
 */
export function useNowTick(intervalMs = 10_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let id: number | undefined
    const stop = () => {
      if (id !== undefined) window.clearInterval(id)
      id = undefined
    }
    const start = () => {
      stop()
      if (document.hidden) return
      setNow(Date.now())
      id = window.setInterval(() => setNow(Date.now()), intervalMs)
    }
    start()
    document.addEventListener('visibilitychange', start)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', start)
    }
  }, [intervalMs])
  return now
}
