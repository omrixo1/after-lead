import type { ReactNode } from 'react'

import { LIFECYCLE_SOFT_TONE, softTone, type SoftTone } from '../theme/tokens'
import { StatusPill } from './status-pill'

export type StatusToneName = SoftTone

/**
 * Carte de couleurs unique des statuts (lifecycle). Les libellés restent
 * traduits par l’appelant — jamais d’énumération affichée telle quelle.
 */
export const ORDER_STATUS_TONE: Record<string, StatusToneName> = LIFECYCLE_SOFT_TONE

/** Pastille de statut universelle — délègue à StatusPill soft. */
function StatusBadge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: StatusToneName
  children: ReactNode
  className?: string
}) {
  return (
    <StatusPill
      label={children}
      tone={tone}
      className={className}
    />
  )
}

/** Classes soft exposées pour cas rares hors StatusPill. */
export { softTone }

export { StatusBadge }
