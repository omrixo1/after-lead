import type { ReactNode } from 'react'

import { cn } from '../cn'
import { RollingNumber } from './rolling-number'

/**
 * Carte KPI universelle : libellé 12 px, valeur 24 px dont les chiffres qui
 * changent roulent (`RollingNumber`).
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
        'flex h-full flex-col rounded-xl bg-surface-2 p-4 shadow-card transition-shadow duration-[120ms]',
        className,
      )}
    >
      <p className="text-kpi-label text-muted-foreground">{label}</p>
      <p
        className="text-kpi-value nums mt-1 text-foreground"
        title={valueTitle}
      >
        <RollingNumber
          value={typeof value === 'number' ? (format ?? ((n: number) => String(Math.round(n))))(value) : value}
        />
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
