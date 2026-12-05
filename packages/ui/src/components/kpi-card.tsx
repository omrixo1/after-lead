import type { ReactNode } from 'react'

import { cn } from '../cn'
import { TweenNumber } from '../motion/TweenNumber'

/**
 * Carte KPI universelle : libellé 12 px, valeur 24 px interpolée
 * quand elle change (400 ms via le système de mouvement).
 */
function KpiCard({
  label,
  value,
  hint,
  format,
  className,
  valueTitle,
}: {
  label: string
  value: number | string
  hint?: ReactNode
  format?: (n: number) => string
  className?: string
  /** Tooltip sur la valeur (ex. montant complet quand la carte affiche un compact). */
  valueTitle?: string
}) {
  return (
    <div
      className={cn(
        'flex h-full flex-col rounded-[20px] bg-surface shadow-card border-0-secondary p-3 shadow-none transition-shadow duration-[120ms]',
        className,
      )}
    >
      <p className="text-kpi-label text-muted-foreground">{label}</p>
      <p
        className="text-kpi-value nums mt-1 text-foreground"
        title={valueTitle}
      >
        {typeof value === 'number' ? <TweenNumber value={value} format={format} /> : value}
      </p>
      {hint ? (
        <div className="text-body-sm mt-1 min-w-0 truncate text-muted-foreground">
          {hint}
        </div>
      ) : null}
    </div>
  )
}

export { KpiCard }
