import { useEffect, useRef, useState } from 'react'

/** Show a busy affordance only after `delayMs`, then keep it at least `minMs` once shown. */
export const SEARCH_BUSY_DELAY_MS = 120
export const SEARCH_BUSY_MIN_MS = 250

/**
 * Shopify-style delayed pending flag: no flash on cached / fast answers; once the bar or
 * skeleton appears it stays long enough to read (default 120 → show, 250 min hold).
 */
export function useDelayedBusy(
  busy: boolean,
  opts?: { delayMs?: number; minMs?: number },
): boolean {
  const delayMs = opts?.delayMs ?? SEARCH_BUSY_DELAY_MS
  const minMs = opts?.minMs ?? SEARCH_BUSY_MIN_MS
  const [shown, setShown] = useState(false)
  const shownAtRef = useRef<number | null>(null)

  useEffect(() => {
    let showTimer: ReturnType<typeof setTimeout> | undefined
    let hideTimer: ReturnType<typeof setTimeout> | undefined

    if (busy) {
      if (shown) return
      showTimer = setTimeout(() => {
        shownAtRef.current = Date.now()
        setShown(true)
      }, delayMs)
    } else if (shown) {
      const elapsed = Date.now() - (shownAtRef.current ?? Date.now())
      const left = Math.max(0, minMs - elapsed)
      hideTimer = setTimeout(() => {
        shownAtRef.current = null
        setShown(false)
      }, left)
    } else {
      shownAtRef.current = null
    }

    return () => {
      if (showTimer) clearTimeout(showTimer)
      if (hideTimer) clearTimeout(hideTimer)
    }
  }, [busy, delayMs, minMs, shown])

  return shown
}
