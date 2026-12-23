import { startTransition, useEffect, useState } from 'react'

import { isMotionTestEnv } from './motion-env'

/** Rows that fill a screen: rendered with the page, the rest right after. */
export const FIRST_PAINT_ROWS = 12

const waiting: Array<() => void> = []
let pumping = false

const whenIdle = (run: () => void) =>
  typeof window.requestIdleCallback === 'function'
    ? window.requestIdleCallback(run, { timeout: 200 })
    : window.setTimeout(run, 0)

/** One heavy block per idle slot, with a frame in between, so their commits do not add up. */
function pump() {
  if (pumping) return
  pumping = true
  whenIdle(() => {
    const next = waiting.shift()
    if (next) startTransition(next)
    requestAnimationFrame(() => {
      pumping = false
      if (waiting.length) pump()
    })
  })
}

/**
 * False on the first paint, true shortly after. The switch is a transition, so React yields while
 * rendering what it guards (charts, the rows below the fold) and input stays responsive.
 */
export function useAfterFirstPaint(): boolean {
  const [ready, setReady] = useState(isMotionTestEnv)
  useEffect(() => {
    if (ready) return
    const release = () => setReady(true)
    waiting.push(release)
    pump()
    return () => {
      const at = waiting.indexOf(release)
      if (at >= 0) waiting.splice(at, 1)
    }
  }, [ready])
  return ready
}
