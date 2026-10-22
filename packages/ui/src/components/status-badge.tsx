import type { ReactNode } from 'react'

import { cn } from '../cn'

export type StatusToneName =
  | 'neutral'
  | 'green'
  | 'amber'
  | 'red'
  | 'blue'
  | 'violet'
  | 'orange'

const TONE_CLASS: Record<StatusToneName, string> = {
  neutral:
    'bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
  green:
    'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-100',
  amber:
    'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-100',
  red: 'bg-red-100 text-red-900 dark:bg-red-500/20 dark:text-red-100',
  blue: 'bg-blue-100 text-blue-900 dark:bg-blue-500/20 dark:text-blue-100',
  violet:
    'bg-violet-100 text-violet-900 dark:bg-violet-500/20 dark:text-violet-100',
  orange:
    'bg-orange-100 text-orange-900 dark:bg-orange-500/20 dark:text-orange-100',
}

/**
 * Carte de couleurs unique des statuts (commandes). Les libellés restent
 * traduits par l’appelant — jamais d’énumération affichée telle quelle.
 */
export const ORDER_STATUS_TONE: Record<string, StatusToneName> = {
  PENDING: 'amber',
  POSTPONED: 'orange',
  CONFIRMED: 'green',
  AWAITING_STOCK: 'amber',
  PREPARING: 'blue',
  READY: 'violet',
  SHIPPED: 'blue',
  OUT_FOR_DELIVERY: 'blue',
  DELIVERED: 'green',
  CANCELLED: 'red',
  RETURNED: 'red',
  UNREACHABLE: 'red',
  ACTIVE: 'green',
  DISABLED: 'neutral',
  CONNECTED: 'green',
  ERROR: 'red',
}

/** Pastille de statut universelle : une seule forme, couleurs par ton. */
function StatusBadge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: StatusToneName
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors duration-[180ms] ease-[cubic-bezier(0.2,0,0,1)]',
        TONE_CLASS[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

export { StatusBadge }
