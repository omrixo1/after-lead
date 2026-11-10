import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'

import { isMotionTestEnv, useMotionEnabled } from './motion-env'
import { MOTION_EASE, MOTION_DURATION, MOTION_TRANSITION } from './tokens'

/**
 * Transition de page : le contenu entrant glisse de 6 px en fondu (200 ms),
 * le contenu sortant s’efface (120 ms) par-dessus, sans retarder la nouvelle page
 * (`popLayout` : la page sortante passe en absolu, le parent doit être positionné).
 * L’ossature (sidebar, header) reste fixe. Animations réduites : fondu seul.
 * `children` doit être figé par l’app (outlet + location de la page) pour que la page
 * sortante continue d’afficher l’ancienne route pendant son fondu.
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
  if (isMotionTestEnv()) {
    return (
      <div key={routeKey} className={className}>
        {children}
      </div>
    )
  }
  return (
    <AnimatePresence mode="popLayout">
      <motion.div
        key={routeKey}
        className={className}
        initial={{ opacity: 0, y: enabled ? 6 : 0 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, transition: MOTION_TRANSITION.exit }}
        transition={{ duration: enabled ? MOTION_DURATION.base : MOTION_DURATION.fast, ease: MOTION_EASE.standard }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}
