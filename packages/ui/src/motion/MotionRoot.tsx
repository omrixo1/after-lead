import { MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'

import { ToastHost } from '../feedback/ToastHost'
import { isMotionTestEnv, useIsRtl, useMotionEnabled } from './motion-env'

/**
 * Racine mouvement des apps (marchand + admin).
 * - Animations réduites (préférence système ou réglage Apparence) : Motion ne
 *   garde que l’opacité.
 * - En test, tout est instantané (pas de régression visuelle ni d’attente).
 * - Monte le viewport toast global (feedback vivant partagé).
 */
export function MotionRoot({
  children,
  dismissLabel = 'Close',
}: {
  children: ReactNode
  dismissLabel?: string
}) {
  const rtl = useIsRtl()
  const enabled = useMotionEnabled()
  return (
    <MotionConfig reducedMotion={isMotionTestEnv() || !enabled ? 'always' : 'never'}>
      {children}
      <ToastHost dismissLabel={dismissLabel} rtl={rtl} />
    </MotionConfig>
  )
}
