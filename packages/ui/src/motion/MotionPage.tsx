import { motion } from 'motion/react'
import type { ReactNode } from 'react'

import { isMotionTestEnv, useMotionEnabled } from './motion-env'
import { MOTION_DURATION, MOTION_EASE } from './tokens'

/**
 * Content enter: 120 ms opacity + 4 px translateY. No exit (keeps previous page
 * stable under Suspense; AppShell / layout owns the instance).
 * AppShell passes a section-stable `routeKey` (first two path segments) so chrome
 * does not re-animate when only the child route changes.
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
      initial={enabled ? { opacity: 0, y: 4 } : false}
      animate={{ opacity: 1, y: 0 }}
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
