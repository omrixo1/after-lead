import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react'

import { LIFECYCLE_SOFT_TONE, softTone, type SoftTone } from '../theme/tokens'
import { StatusPill, type StatusProgress } from './status-pill'

export type StatusToneName = SoftTone

/**
 * Carte de couleurs unique des statuts (lifecycle). Les libellés restent
 * traduits par l’appelant — jamais d’énumération affichée telle quelle.
 */
export const ORDER_STATUS_TONE: Record<string, StatusToneName> = LIFECYCLE_SOFT_TONE

type StatusBadgeBase = {
  tone?: StatusToneName
  progress?: StatusProgress | null
  muted?: boolean
  /** Alert / non-lifecycle chips keep a Lucide icon (no progress). */
  icon?: ReactNode
  children: ReactNode
  className?: string
  color?: string | null
  /**
   * Tooltip only when it adds info beyond the visible label
   * (e.g. « Depuis 3 j · par Dali », blocked reason). Never repeat the label.
   */
  title?: string
}

export type StatusBadgeProps = StatusBadgeBase &
  (
    | ({ interactive?: false } & Omit<HTMLAttributes<HTMLSpanElement>, 'color'>)
    | ({ interactive: true } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'>)
  )

/**
 * Pastille de statut universelle — délègue à StatusPill soft.
 * `interactive`: badge is the hit target (own-tone hover, chevron, menu trigger).
 * Do not wrap with CellTrigger grey chrome.
 */
const StatusBadge = forwardRef<HTMLButtonElement | HTMLSpanElement, StatusBadgeProps>(
  function StatusBadge(
    {
      tone = 'neutral',
      progress,
      muted = false,
      icon,
      children,
      className,
      color,
      title,
      interactive = false,
      ...rest
    },
    ref,
  ) {
    if (interactive) {
      return (
        <StatusPill
          ref={ref}
          label={children}
          tone={tone}
          progress={progress}
          muted={muted}
          icon={icon}
          color={color}
          title={title}
          className={className}
          interactive
          {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}
        />
      )
    }
    return (
      <StatusPill
        ref={ref}
        label={children}
        tone={tone}
        progress={progress}
        muted={muted}
        icon={icon}
        color={color}
        title={title}
        className={className}
        {...(rest as HTMLAttributes<HTMLSpanElement>)}
      />
    )
  },
)

/** Classes soft exposées pour cas rares hors StatusPill. */
export { softTone }

export { StatusBadge }
