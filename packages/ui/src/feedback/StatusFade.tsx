import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'

import { cn } from '../cn'
import { useMotionEnabled } from '../motion/motion-env'
import { MOTION_TRANSITION } from '../motion/tokens'

/** Small status pill that fades in/out (preferred over full-width banners). */
export function StatusFade({
  visible,
  children,
  className,
}: {
  visible: boolean
  children: ReactNode
  className?: string
}) {
  const enabled = useMotionEnabled()
  return (
    <AnimatePresence initial={false}>
      {visible ? (
        <motion.span
          key="status"
          className={cn(
            'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
            className,
          )}
          initial={enabled ? { opacity: 0, y: -2 } : false}
          animate={{ opacity: 1, y: 0 }}
          exit={enabled ? { opacity: 0, y: -2 } : { opacity: 0 }}
          transition={enabled ? MOTION_TRANSITION.base : { duration: 0 }}
        >
          {children}
        </motion.span>
      ) : null}
    </AnimatePresence>
  )
}

/** Height expand/collapse for inline banners — no layout jump. */
export function ExpandBanner({
  open,
  children,
  className,
}: {
  open: boolean
  children: ReactNode
  className?: string
}) {
  const enabled = useMotionEnabled()
  return (
    <motion.div
      initial={false}
      animate={
        enabled
          ? { height: open ? 'auto' : 0, opacity: open ? 1 : 0 }
          : { height: open ? 'auto' : 0, opacity: open ? 1 : 0 }
      }
      transition={enabled ? MOTION_TRANSITION.base : { duration: 0 }}
      className={cn('overflow-hidden', className)}
    >
      {children}
    </motion.div>
  )
}
