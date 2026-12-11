// i18n-ignore-file — number formatters, no UI copy.
import { formatDurationHours, formatCount, formatPct } from '@/pages/analytics/analytics-format'

/**
 * KPI money: no useless decimals (« 0 TND », « 12 450 TND »).
 * Round to whole TND on cards; keep 3 decimals only in tables.
 */
export function formatMoneyKpi(amount: number | null | undefined, currency = 'TND'): string {
  if (amount == null || !Number.isFinite(amount)) return '—'
  const body = new Intl.NumberFormat('fr-TN', {
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(Math.round(amount))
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

/** Plural bag count: « 1 sac » / « 2 sacs » (FR); EN/AR via locale-aware plural rules. */
export function formatBagsCount(
  n: number | null | undefined,
  locale: string,
  labels: { one: string; other: string },
): string {
  if (n == null || !Number.isFinite(n)) return '—'
  const count = Math.round(n)
  const body = formatCount(count)
  const plural = new Intl.PluralRules(locale.startsWith('ar') ? 'ar' : locale.startsWith('en') ? 'en' : 'fr').select(
    count,
  )
  const unit = plural === 'one' ? labels.one : labels.other
  return `${body} ${unit}`
}

export { formatDurationHours, formatCount, formatPct }
