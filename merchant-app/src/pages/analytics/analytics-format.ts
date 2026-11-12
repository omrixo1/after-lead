import { formatDuration } from '@afterlead/shared'

import { getAppLocale } from '@/lib/i18n'
import { formatMoneyTn, resolveDelta, type DeltaDisplay } from '@/pages/home/home-format'

export { formatMoneyTn, resolveDelta }
export type { DeltaDisplay }

export function formatCount(n: number | null | undefined, locale = 'fr-TN'): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(n))
}

/** « 53,1 % » — une décimale (Accueil). */
export function formatPct(n: number | null | undefined, locale = 'fr-TN'): string {
  if (n == null || !Number.isFinite(n)) return '—'
  const body = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(n)
  return `${body} %`
}

/** Confirmations / METRICS — deux décimales (« 34,29 % »). */
export function formatPct2(n: number | null | undefined, locale = 'fr-TN'): string {
  if (n == null || !Number.isFinite(n)) return '—'
  const body = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n)
  return `${body} %`
}

export function formatDurationMs(ms: number | null | undefined): string {
  return formatDuration(ms, getAppLocale())
}

/** « 2 j 8 h » / « 2 d 8 h » à partir d’heures décimales, dans la langue de l’utilisateur. */
export function formatDurationHours(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours) || hours < 0) return '—'
  return formatDuration(hours * 3_600_000, getAppLocale())
}

export function statusMessageKey(status: string): `workflow.status.${string}` {
  return `workflow.status.${status}` as `workflow.status.${string}`
}
