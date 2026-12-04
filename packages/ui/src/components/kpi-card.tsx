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
        'flex h-full flex-col rounded-xl bg-surface-2 p-4 shadow-card transition-shadow duration-[120ms]',
        className,
      )}
    >
      <p className="text-[13px] font-semibold text-[#4a4a4a] dark:text-[#a8a8a8]">{label}</p>
      <p
        className="mt-1 text-[20px] font-semibold leading-7 tabular-nums text-[#101010] dark:text-[#f1f1f1]"
        title={valueTitle}
      >
        {typeof value === 'number' ? <TweenNumber value={value} format={format} /> : value}
      </p>
      {hint ? (
        <div className="mt-1 min-w-0 truncate text-[12px] text-[#8a8a8a] dark:text-[#a8a8a8]">
          {hint}
        </div>
      ) : null}
    </div>
  )
}

export { KpiCard }
