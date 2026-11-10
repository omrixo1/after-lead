import { motion } from 'motion/react'
import type { ReactNode } from 'react'

import { isMotionTestEnv, useMotionEnabled } from './motion-env'
import { MOTION_EASE, MOTION_DURATION } from './tokens'

/**
 * Transition de page : le contenu glisse de 6 px en fondu (200 ms),
 * l’ossature (sidebar, header) reste fixe — aucun décalage de layout.
 * Animations réduites : fondu seul.
 * À monter avec une `key` liée à la route (premier segment de préférence).
 */
export function MotionPage({
  routeKey,
  children,
  className,
}: {
  routeKey: string
  children: ReactNode
  className?: string
}) {
  const enabled = useMotionEnabled()
  const testEnv = isMotionTestEnv()
  return (
    <motion.div
      key={routeKey}
      className={className}
      initial={testEnv ? false : { opacity: 0, y: enabled ? 6 : 0 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        testEnv
          ? { duration: 0 }
          : { duration: enabled ? MOTION_DURATION.base : MOTION_DURATION.fast, ease: MOTION_EASE.standard }
      }
    >
      {children}
    </motion.div>
  )
}
