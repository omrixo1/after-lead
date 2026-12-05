import { AnimatePresence, motion } from 'motion/react'
import { useState, type ReactNode } from 'react'

import { cn } from '../cn'
import { isMotionTestEnv, useIsRtl, useMotionEnabled } from './motion-env'
import { MOTION_INSTANT, MOTION_TRANSITION } from './tokens'

const STEP_SLIDE_PX = 24

/** -1 when going back, 1 when going forward; kept until the index changes again. */
function useStepDirection(index: number): number {
  const [track, setTrack] = useState({ index, dir: 1 })
  if (track.index !== index) setTrack({ index, dir: index > track.index ? 1 : -1 })
  return track.index !== index ? (index > track.index ? 1 : -1) : track.dir
}

/**
 * Wizard step body: the next step slides in from the inline end, the previous one leaves
 * toward the inline start (reversed when going back, mirrored in RTL). Reduced motion: fade only.
 */
export function WizardStep({
  stepKey,
  index,
  children,
  className,
}: {
  stepKey: string | number
  index: number
  children: ReactNode
  className?: string
}) {
  const enabled = useMotionEnabled()
  const rtl = useIsRtl()
  const testEnv = isMotionTestEnv()
  const dir = useStepDirection(index)
  const offset = (d: number) => (enabled ? d * STEP_SLIDE_PX * (rtl ? -1 : 1) : 0)
  return (
    <AnimatePresence mode="wait" initial={false} custom={dir}>
      <motion.div
        key={stepKey}
        data-wizard-step=""
        custom={dir}
        variants={{
          enter: (d: number) => ({ opacity: 0, x: offset(d) }),
          center: { opacity: 1, x: 0, transition: testEnv ? MOTION_INSTANT : MOTION_TRANSITION.base },
          exit: (d: number) => ({ opacity: 0, x: offset(-d), transition: testEnv ? MOTION_INSTANT : MOTION_TRANSITION.exit }),
        }}
        initial="enter"
        animate="center"
        exit="exit"
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}

/**
 * Wizard progress: `segments` draws one pill per step, otherwise a continuous bar.
 * Fills grow with `scaleX` from the inline start (no width animation).
 */
export function WizardProgress({
  value,
  total,
  segments = false,
  className,
  fillClassName = 'bg-primary',
  trackClassName = 'bg-neutral-200 dark:bg-white/10',
  label,
}: {
  /** Steps reached, 1-based (step 1 of 4 → 1). */
  value: number
  total: number
  segments?: boolean
  className?: string
  fillClassName?: string
  trackClassName?: string
  /** Accessible name; omit when a visible "Step n of N" text sits next to the bar. */
  label?: string
}) {
  const enabled = useMotionEnabled()
  const rtl = useIsRtl()
  const transition = enabled && !isMotionTestEnv() ? MOTION_TRANSITION.slow : MOTION_INSTANT
  const a11y = label
    ? { role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': value }
    : { 'aria-hidden': true }
  const fill = (scale: number) => (
    <motion.span
      className={cn('absolute inset-0 block', fillClassName)}
      style={{ originX: rtl ? 1 : 0 }}
      initial={false}
      animate={{ scaleX: scale }}
      transition={transition}
    />
  )

  if (segments) {
    return (
      <div className={cn('flex gap-1.5', className)} {...a11y}>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={cn('relative h-1.5 flex-1 overflow-hidden rounded-full', trackClassName)}>
            {fill(i < value ? 1 : 0)}
          </span>
        ))}
      </div>
    )
  }
  return (
    <div className={cn('relative h-1 overflow-hidden', trackClassName, className)} {...a11y}>
      {fill(total > 0 ? Math.min(1, value / total) : 0)}
    </div>
  )
}
