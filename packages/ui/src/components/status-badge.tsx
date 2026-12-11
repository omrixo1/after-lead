import type { ReactNode } from 'react'

import { LIFECYCLE_SOFT_TONE, softTone, type SoftTone } from '../theme/tokens'
import { StatusPill, type StatusProgress } from './status-pill'

export type StatusToneName = SoftTone

/**
 * Carte de couleurs unique des statuts (lifecycle). Les libellés restent
 * traduits par l’appelant — jamais d’énumération affichée telle quelle.
 */
export const ORDER_STATUS_TONE: Record<string, StatusToneName> = LIFECYCLE_SOFT_TONE

/** Pastille de statut universelle — délègue à StatusPill soft. */
function StatusBadge({
  tone = 'neutral',
  progress,
  muted = false,
  icon,
  children,
  className,
}: {
  tone?: StatusToneName
  progress?: StatusProgress | null
  muted?: boolean
  /** Alert / non-lifecycle chips keep a Lucide icon (no progress). */
  icon?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <StatusPill
      label={children}
      tone={tone}
      progress={progress}
      muted={muted}
      icon={icon}
      className={className}
    />
  )
}

/** Classes soft exposées pour cas rares hors StatusPill. */
export { softTone }

export { StatusBadge }
