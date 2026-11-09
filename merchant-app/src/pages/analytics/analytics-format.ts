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
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—'
  return formatDurationHours(ms / 3_600_000)
}

/** « 2 j 8 h » à partir d’heures décimales. */
export function formatDurationHours(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours) || hours < 0) return '—'
  const totalMin = Math.round(hours * 60)
  const d = Math.floor(totalMin / (60 * 24))
  const h = Math.floor((totalMin % (60 * 24)) / 60)
  const m = totalMin % 60
  if (d > 0) return h > 0 ? `${d} j ${h} h` : `${d} j`
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`
  return `${m} min`
}

export function statusMessageKey(status: string): `workflow.status.${string}` {
  return `workflow.status.${status}` as `workflow.status.${string}`
}
