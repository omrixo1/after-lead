import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'

import { useMotionEnabled } from './motion-env'
import { MOTION_EASE, MOTION_SPRING, MOTION_DURATION } from './tokens'

/**
 * Toast partagé : entrée en ressort depuis le bas, empilement naturel,
 * balayage horizontal pour fermer (swipe-to-dismiss). Jamais bloquant.
 */
export function AnimatedToast({
  toastKey,
  onDismiss,
  children,
  className,
}: {
  /** `null` = masqué ; sinon clé stable du toast affiché. */
  toastKey: string | null
  onDismiss: () => void
  children: ReactNode
  className?: string
}) {
  const enabled = useMotionEnabled()
  return (
    <AnimatePresence>
      {toastKey ? (
        <motion.div
          key={toastKey}
          className={className}
          initial={enabled ? { opacity: 0, y: 16, scale: 0.98 } : false}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={
            enabled
              ? { opacity: 0, y: 8, transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.exit } }
              : { opacity: 0, transition: { duration: 0 } }
          }
          transition={enabled ? MOTION_SPRING.gentle : { duration: 0 }}
          drag={enabled ? 'x' : false}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.6}
          onDragEnd={(_, info) => {
            if (Math.abs(info.offset.x) > 80) onDismiss()
          }}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
