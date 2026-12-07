import { startTransition, useLayoutEffect, useState } from 'react'

/** Sections that resolve this close to each other reveal together. */
export const REVEAL_BATCH_WINDOW_MS = 150

let loadingSections = 0
const held = new Set<() => void>()
let windowTimer: ReturnType<typeof setTimeout> | null = null

/** `inTransition`: from the window timer (non-urgent); otherwise inside the commit of the last section to resolve. */
function flushHeld(inTransition: boolean) {
  if (windowTimer != null) clearTimeout(windowTimer)
  windowTimer = null
  const release = [...held]
  held.clear()
  // Same batch of updates: a single commit swaps every held section (one crossfade for all).
  const run = () => {
    for (const fn of release) fn()
  }
  if (inTransition) startTransition(run)
  else run()
}

/**
 * Loading flag to render with. A section whose data arrives while other sections on screen are still
 * loading waits (at most {@link REVEAL_BATCH_WINDOW_MS}) so the ones resolving within that window swap
 * their skeleton in the same frame instead of popping one by one. With nothing else loading it reveals
 * at once (no added delay).
 */
export function useBatchedReveal(loading: boolean): boolean {
  const [shownLoading, setShownLoading] = useState(loading)

  useLayoutEffect(() => {
    if (!loading) return
    loadingSections += 1
    return () => {
      loadingSections -= 1
    }
  }, [loading])

  useLayoutEffect(() => {
    if (loading) {
      setShownLoading(true)
      return
    }
    const release = () => setShownLoading(false)
    if (loadingSections === 0) {
      flushHeld(false)
      release()
      return
    }
    held.add(release)
    windowTimer ??= setTimeout(() => flushHeld(true), REVEAL_BATCH_WINDOW_MS)
    return () => {
      held.delete(release)
    }
  }, [loading])

  return loading || shownLoading
}
