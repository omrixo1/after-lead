import { motion } from 'motion/react'
import type { ReactNode } from 'react'

import { isMotionTestEnv, useMotionEnabled } from './motion-env'
import { MOTION_DURATION, MOTION_EASE } from './tokens'

/**
 * Route enter only: opacity fade. No Y translate — a 4 px slide was shifting
 * route skeletons vs content (and counting as a layout jump in audits).
 * No exit (keeps previous page stable under Suspense; AppShell owns the instance).
 */
export function MotionPage({
  routeKey,
  children,
  className,
  ...rest
}: {
  routeKey: string
  children: ReactNode
  className?: string
} & Record<string, unknown>) {
  const enabled = useMotionEnabled()
  if (isMotionTestEnv()) {
    return (
      <div key={routeKey} className={className} {...rest}>
        {children}
      </div>
    )
  }
  return (
    <motion.div
      key={routeKey}
      className={className}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{
        duration: enabled ? MOTION_DURATION.page : 0,
        ease: MOTION_EASE.enter,
      }}
      {...rest}
    >
      {children}
    </motion.div>
  )
}
