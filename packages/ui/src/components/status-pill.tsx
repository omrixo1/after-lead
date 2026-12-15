import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '../cn'
import { softTone, type SoftTone } from '../theme/tokens'
import { StatusProgressIcon, type StatusProgress } from './status-progress-icon'

export type { StatusProgress }

/**
 * Soft status badge §4 (Shopify admin 2026):
 * h-20px, radius 8, pad 2/8/2/6, gap 4, text 12/16 medium tabular.
 * Progress glyph (14px) or custom Lucide icon; ▾ only on hover/focus (space reserved).
 */
export function StatusPill({
  label,
  tone = 'neutral',
  color,
  interactive = false,
  icon,
  progress,
  muted = false,
  className,
  title,
}: {
  label: ReactNode
  tone?: SoftTone
  /** Couleur custom (ex. étape workflow) — remplace le tone. */
  color?: string | null
  interactive?: boolean
  /**
   * Custom leading icon (alerts keep Lucide). Ignored when `progress` is set
   * unless you pass `progress={undefined}` and an icon.
   */
  icon?: 'check' | ReactNode
  /** Lifecycle progress glyph — preferred over per-status Lucide icons. */
  progress?: StatusProgress | null
  /** Secondary label colour (Annulée / Injoignable). */
  muted?: boolean
  className?: string
  title?: string
}) {
  const soft = softTone[tone]
  const showProgress = progress === 'incomplete' || progress === 'partial' || progress === 'complete'
  const hasLeadingIcon = showProgress || icon != null

  return (
    <span
      title={title}
      className={cn(
        'al-status-crossfade group/pill text-badge inline-flex h-5 max-w-full items-center gap-1 rounded-lg border border-transparent py-0.5 pe-2',
        hasLeadingIcon ? 'ps-1.5' : 'ps-2',
        !color && soft.wrap,
        muted && 'text-content-secondary',
        interactive &&
          'motion-press cursor-pointer transition-[filter,background-color] duration-[120ms] ease-out hover:brightness-[0.96] dark:hover:brightness-[1.12]',
        className,
      )}
      style={
        color
          ? {
              background: `color-mix(in srgb, ${color} 22%, var(--al-pill-mix, #ffffff))`,
              color: muted ? undefined : color,
              borderColor: 'transparent',
            }
          : undefined
      }
    >
      {showProgress ? (
        <StatusProgressIcon progress={progress} />
      ) : icon === 'check' ? (
        // typography-ignore: icon/badge glyph size
        <span className="inline-flex size-3.5 shrink-0 items-center justify-center text-[10px]" aria-hidden>
          ✓
        </span>
      ) : icon ? (
        <span aria-hidden className="inline-flex size-3.5 shrink-0 items-center justify-center [&_svg]:size-3.5 [&_svg]:stroke-[2]">
          {icon}
        </span>
      ) : null}
      <span className={cn('truncate', muted && 'text-content-secondary')}>{label}</span>
      {interactive ? (
        // Reserve width so hover ▾ does not widen the badge.
        <span className="inline-flex size-3 shrink-0 items-center justify-center" aria-hidden>
          <ChevronDown className="size-3 !opacity-0 transition-opacity duration-[120ms] group-hover:!opacity-70 group-hover/pill:!opacity-70 group-focus-within/pill:!opacity-70 group-hover/trigger:!opacity-70 group-focus-within/trigger:!opacity-70 group-data-[state=open]/trigger:!opacity-70 group-hover/cell-trigger:!opacity-70 group-data-[state=open]/cell-trigger:!opacity-70" />
        </span>
      ) : null}
    </span>
  )
}
