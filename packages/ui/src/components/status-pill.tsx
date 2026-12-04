import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '../cn'
import { softTone, type SoftTone } from '../theme/tokens'

/**
 * Soft status pill §4: h-20px, radius 8px, 12px/18px medium, 16px icon.
 */
export function StatusPill({
  label,
  tone = 'neutral',
  color,
  interactive = false,
  icon,
  className,
  title,
}: {
  label: ReactNode
  tone?: SoftTone
  /** Couleur custom (ex. étape workflow) — remplace le tone. */
  color?: string | null
  interactive?: boolean
  /** `'check'` (legacy) or a 16px icon node shown instead of the dot. */
  icon?: 'check' | ReactNode
  className?: string
  title?: string
}) {
  const soft = softTone[tone]
  const hasLeadingIcon = icon != null
  return (
    <span
      title={title}
      className={cn(
        'al-status-crossfade group/pill text-badge inline-flex h-5 max-w-full items-center gap-1 rounded-lg border border-transparent py-px pe-1.5',
        hasLeadingIcon ? 'ps-1' : 'ps-1.5',
        !color && soft.wrap,
        interactive && 'cursor-pointer',
        className,
      )}
      style={
        color
          ? {
              background: `color-mix(in srgb, ${color} 22%, var(--al-pill-mix, #ffffff))`,
              color,
              borderColor: 'transparent',
            }
          : undefined
      }
    >
      {icon === 'check' ? (
        // typography-ignore: icon/badge glyph size
        <span className="inline-flex size-4 shrink-0 items-center justify-center text-[10px]" aria-hidden>
          ✓
        </span>
      ) : icon ? (
        <span aria-hidden className="inline-flex size-4 shrink-0 [&_svg]:size-4 [&_svg]:stroke-[2.25]">
          {icon}
        </span>
      ) : (
        <span
          className={cn('al-status-crossfade size-1.5 shrink-0 rounded-full', !color && soft.dot)}
          style={color ? { background: color } : undefined}
          aria-hidden
        />
      )}
      <span className="truncate">{label}</span>
      {interactive ? (
        <ChevronDown className="size-3 shrink-0 opacity-0 transition-opacity duration-[120ms] group-hover/pill:opacity-70" />
      ) : null}
    </span>
  )
}