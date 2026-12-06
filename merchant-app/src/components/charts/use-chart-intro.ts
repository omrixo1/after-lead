import { useEffect, useState } from 'react'
import { useMotionEnabled } from '@afterlead/ui'

/**
 * Recharts intro on first reveal only (line draws in, bars grow from the baseline, donut sweeps).
 * Later data changes (filters, dates) update in place without replaying it; reduced motion skips it.
 */
export function useChartIntro(durationMs: number): { isAnimationActive: boolean; animationDuration: number; animationEasing: 'ease-out' } {
  const motion = useMotionEnabled()
  const [intro, setIntro] = useState(true)
  useEffect(() => {
    const id = window.setTimeout(() => setIntro(false), durationMs + 100)
    return () => window.clearTimeout(id)
  }, [durationMs])
  return { isAnimationActive: motion && intro, animationDuration: durationMs, animationEasing: 'ease-out' }
}
