import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '../cn'
import { softTone, type SoftTone } from '../theme/tokens'

/**
 * Pastille soft universelle (§6): h-20px, radius 8px, 12px 550, 12px icon left.
 * Always shows a status shape (dot / check / custom icon) — colour alone is not enough.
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
  /** `'check'` (legacy) or a 12px icon node shown instead of the dot. */
  icon?: 'check' | ReactNode
  className?: string
  title?: string
}) {
  const soft = softTone[tone]
  return (
    <span
      title={title}
      className={cn(
        'al-status-crossfade group/pill inline-flex h-5 max-w-full items-center gap-1 rounded-lg border border-transparent px-2 text-[12px] leading-none font-semibold',
        !color && soft.wrap,
        interactive && 'cursor-pointer',
        className,
      )}
      style={
        color
          ? {
              // Filled pill (mockup): tinted solid bg + stage colour as text — not translucent wash.
              background: `color-mix(in srgb, ${color} 22%, var(--al-pill-mix, #ffffff))`,
              color,
              borderColor: 'transparent',
            }
          : undefined
      }
    >
      {icon === 'check' ? (
        <span className="inline-flex size-3 shrink-0 items-center justify-center text-[10px]" aria-hidden>
          ✓
        </span>
      ) : icon ? (
        <span aria-hidden className="inline-flex size-3 shrink-0 [&_svg]:size-3 [&_svg]:stroke-[2.25]">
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
