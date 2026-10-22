import { MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'

import { isMotionTestEnv } from './motion-env'

/**
 * Racine mouvement des apps (marchand + admin).
 * - `reducedMotion="user"` : Motion respecte `prefers-reduced-motion`.
 * - En test, tout est instantané (pas de régression visuelle ni d’attente).
 * Le réglage Apparence « Animations réduites » est pris en charge par
 * `useMotionEnabled()` dans chaque composant partagé (durées à 0),
 * et par le CSS global (`data-motion="reduced"`).
 */
export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion={isMotionTestEnv() ? 'always' : 'user'}>
      {children}
    </MotionConfig>
  )
}
