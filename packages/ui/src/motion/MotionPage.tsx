import { motion } from 'motion/react'
import type { ReactNode } from 'react'

import { isMotionTestEnv, useMotionEnabled } from './motion-env'
import { MOTION_DURATION, MOTION_EASE } from './tokens'

/**
 * Route enter only: 180 ms opacity + 4 px translate. No exit (keeps previous
 * page stable under Suspense; AppShell owns the single instance).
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
    <motion.div
      key={routeKey}
      className={className}
      initial={{ opacity: 0, y: enabled ? 4 : 0 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: enabled ? MOTION_DURATION.page : 0,
        ease: MOTION_EASE.enter,
      }}
    >
      {children}
    </motion.div>
  )
}
