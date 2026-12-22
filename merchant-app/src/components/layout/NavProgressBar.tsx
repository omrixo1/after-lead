import { useEffect, useState } from 'react'

/** 2 px brand-orange bar at the very top, only once a navigation has been pending for 150 ms. */
export const NAV_PROGRESS_DELAY_MS = 150

export function NavProgressBar({ pendingKey }: { pendingKey: string | null }) {
  const [shownFor, setShownFor] = useState<string | null>(null)
  useEffect(() => {
    if (!pendingKey) return
    const id = window.setTimeout(() => setShownFor(pendingKey), NAV_PROGRESS_DELAY_MS)
    return () => window.clearTimeout(id)
  }, [pendingKey])
  if (!pendingKey || shownFor !== pendingKey) return null
  return (
    <div aria-hidden data-testid="nav-progress" className="pointer-events-none fixed inset-x-0 top-0 z-[250] h-0.5">
      <div className="nav-progress-bar h-full bg-brand-orange" />
    </div>
  )
}
