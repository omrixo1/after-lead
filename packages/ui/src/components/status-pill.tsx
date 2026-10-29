import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '../cn'
import { softTone, type SoftTone } from '../theme/tokens'

/**
 * Pastille soft universelle : fond 10%, bordure 25%, texte plus foncé, point 6px.
 * Chevron uniquement au survol si `interactive`.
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
  icon?: 'check'
  className?: string
  title?: string
}) {
  const soft = softTone[tone]
  return (
    <span
      title={title}
      className={cn(
        'group/pill inline-flex h-6 max-w-full items-center gap-1.5 rounded-full border px-2.5 text-[12px] leading-none font-medium transition-colors duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)]',
        !color && soft.wrap,
        interactive && 'cursor-pointer',
        className,
      )}
      style={
        color
          ? { background: `${color}1a`, borderColor: `${color}40`, color }
          : undefined
      }
    >
      {icon === 'check' ? (
        <span className="text-[10px]" aria-hidden>
          ✓
        </span>
      ) : (
        <span
          className={cn('size-1.5 shrink-0 rounded-full', !color && soft.dot)}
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
