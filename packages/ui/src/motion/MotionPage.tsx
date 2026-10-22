import { motion } from 'motion/react'
import type { ReactNode } from 'react'

import { useMotionEnabled } from './motion-env'
import { MOTION_EASE, MOTION_DURATION } from './tokens'

/**
 * Transition de page : le contenu glisse de 6 px en fondu (180 ms),
 * l’ossature (sidebar, header) reste fixe — aucun décalage de layout.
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
  return (
    <motion.div
      key={routeKey}
      className={className}
      initial={enabled ? { opacity: 0, y: 6 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={
        enabled
          ? { duration: MOTION_DURATION.base, ease: MOTION_EASE.standard }
          : { duration: 0 }
      }
    >
      {children}
    </motion.div>
  )
}
