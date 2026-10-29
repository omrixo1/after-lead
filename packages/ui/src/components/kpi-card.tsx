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
        'flex h-full flex-col rounded-xl border border-neutral-200 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-shadow duration-[120ms] hover:shadow-sm dark:border-white/[0.08] dark:bg-neutral-900 dark:shadow-none',
        className,
      )}
    >
      <p className="text-[12px] font-medium text-neutral-500 dark:text-neutral-400">{label}</p>
      <p
        className="mt-1 text-[24px] font-semibold leading-8 tabular-nums text-neutral-900 dark:text-neutral-50"
        title={valueTitle}
      >
        {typeof value === 'number' ? <TweenNumber value={value} format={format} /> : value}
      </p>
      {hint ? (
        <div className="mt-1 min-w-0 truncate text-[12px] text-neutral-500 dark:text-neutral-400">
          {hint}
        </div>
      ) : null}
    </div>
  )
}

export { KpiCard }
