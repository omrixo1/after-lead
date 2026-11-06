import { MotionConfig } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'

import { ToastHost } from '../feedback/ToastHost'
import { isMotionTestEnv } from './motion-env'

/**
 * Racine mouvement des apps (marchand + admin).
 * - `reducedMotion="user"` : Motion respecte `prefers-reduced-motion`.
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
  const [rtl, setRtl] = useState(false)
  useEffect(() => {
    const sync = () => setRtl(document.documentElement.dir === 'rtl')
    sync()
    const obs = new MutationObserver(sync)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['dir'] })
    return () => obs.disconnect()
  }, [])

  return (
    <MotionConfig reducedMotion={isMotionTestEnv() ? 'always' : 'user'}>
      {children}
      <ToastHost dismissLabel={dismissLabel} rtl={rtl} />
    </MotionConfig>
  )
}
