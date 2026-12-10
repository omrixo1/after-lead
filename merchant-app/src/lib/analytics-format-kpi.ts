// i18n-ignore-file — number formatters, no UI copy.
import { formatDurationHours, formatCount, formatPct } from '@/pages/analytics/analytics-format'

/** KPI money: no trailing decimals above 1 000 (« 12 450 TND »); 3 decimals under. */
export function formatMoneyKpi(amount: number | null | undefined, currency = 'TND'): string {
  if (amount == null || !Number.isFinite(amount)) return '—'
  const abs = Math.abs(amount)
  if (abs >= 1_000) {
    const body = new Intl.NumberFormat('fr-TN', {
      maximumFractionDigits: 0,
      minimumFractionDigits: 0,
    }).format(Math.round(amount))
    return `${body} ${currency}`
  }
  const body = new Intl.NumberFormat('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(amount)
  return `${body} ${currency}`
}

/** Table money keeps 3 decimals. */
export function formatMoneyTable(amount: number | null | undefined, currency = 'TND'): string {
  if (amount == null || !Number.isFinite(amount)) return '—'
  const body = new Intl.NumberFormat('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(amount)
  return `${body} ${currency}`
}

export { formatDurationHours, formatCount, formatPct }
