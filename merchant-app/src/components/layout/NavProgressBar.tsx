import { SETTINGS_MOTION } from '@afterlead/ui'
import { useEffect, useState } from 'react'

/** 2 px brand-orange bar at the very top, only once a navigation has been pending for 800 ms. */
export const NAV_PROGRESS_DELAY_MS = SETTINGS_MOTION.progressDelayMs

type Phase = 'hidden' | 'creep' | 'complete' | 'fade'

export function NavProgressBar({ pendingKey }: { pendingKey: string | null }) {
  const [phase, setPhase] = useState<Phase>('hidden')
  const [shownFor, setShownFor] = useState<string | null>(null)

  useEffect(() => {
    if (!pendingKey) return
    const id = window.setTimeout(() => {
      setShownFor(pendingKey)
      setPhase('creep')
    }, NAV_PROGRESS_DELAY_MS)
    return () => window.clearTimeout(id)
  }, [pendingKey])

  useEffect(() => {
    if (pendingKey) return
    if (phase !== 'creep' && phase !== 'complete') {
      if (phase === 'hidden') setShownFor(null)
      return
    }
    setPhase('complete')
    const done = window.setTimeout(() => setPhase('fade'), SETTINGS_MOTION.progressCompleteMs)
    const hide = window.setTimeout(() => {
      setPhase('hidden')
      setShownFor(null)
    }, SETTINGS_MOTION.progressCompleteMs + SETTINGS_MOTION.progressFadeMs)
    return () => {
      window.clearTimeout(done)
      window.clearTimeout(hide)
    }
  }, [pendingKey, phase])

  if (phase === 'hidden' || !shownFor) return null
  return (
    <div
      aria-hidden
      data-testid="nav-progress"
      data-fade={phase === 'fade' ? '' : undefined}
      className="nav-progress pointer-events-none fixed inset-x-0 top-0 z-[250] h-0.5"
    >
      <div
        className="nav-progress-bar h-full bg-brand-orange"
        data-complete={phase === 'complete' || phase === 'fade' ? '' : undefined}
      />
    </div>
  )
}
