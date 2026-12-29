import { dateFormatter } from './intl-cache.js'

export type AppLocale = 'fr' | 'en' | 'ar'

export function localeTag(locale: AppLocale): string {
  if (locale === 'ar') return 'ar-TN-u-ca-gregory-hc-h23-nu-latn'
  if (locale === 'en') return 'en-GB-u-ca-gregory-hc-h23-nu-latn'
  return 'fr-TN-u-ca-gregory-hc-h23-nu-latn'
}

export function formatDateTime(iso: string | Date, locale: AppLocale = 'fr'): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  if (Number.isNaN(d.getTime())) return '—'
  return dateFormatter(localeTag(locale), {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(d)
}

export function formatDate(iso: string | Date, locale: AppLocale = 'fr'): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  if (Number.isNaN(d.getTime())) return '—'
  return dateFormatter(localeTag(locale), { dateStyle: 'medium' }).format(d)
}

export const DURATION_UNITS: Record<AppLocale, { min: string; h: string; d: string; s: string }> = {
  fr: { min: 'min', h: 'h', d: 'j', s: 's' },
  en: { min: 'min', h: 'h', d: 'd', s: 's' },
  ar: { min: 'د', h: 'س', d: 'ي', s: 'ث' },
}

/** Time of day without seconds (« 14:05 »). */
export function formatTime(iso: string | Date, locale: AppLocale = 'fr'): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  if (Number.isNaN(d.getTime())) return '—'
  return dateFormatter(localeTag(locale), { timeStyle: 'short' }).format(d)
}

/**
 * Human duration, never in seconds: « 45 min », « 5 h 20 min », « 2 j 8 h », « 12 j ».
 * Under a minute reads « < 1 min »; days past 2 drop the hours.
 */
export function formatDuration(ms: number | null | undefined, locale: AppLocale = 'fr'): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—'
  const u = DURATION_UNITS[locale]
  const totalMin = Math.floor(ms / 60_000)
  if (totalMin < 1) return `< 1 ${u.min}`
  const d = Math.floor(totalMin / (60 * 24))
  const h = Math.floor((totalMin % (60 * 24)) / 60)
  const m = totalMin % 60
  if (d > 2) return `${d} ${u.d}`
  if (d > 0) return h > 0 ? `${d} ${u.d} ${h} ${u.h}` : `${d} ${u.d}`
  if (h > 0) return m > 0 ? `${h} ${u.h} ${m} ${u.min}` : `${h} ${u.h}`
  return `${m} ${u.min}`
}

/**
 * Call-floor duration: « 2 min 35 s », « 17 h », « 4 j 2 h ». Seconds stay under one hour.
 */
export function formatCallDuration(ms: number | null | undefined, locale: AppLocale = 'fr'): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—'
  const u = DURATION_UNITS[locale]
  const totalSec = Math.round(ms / 1000)
  const d = Math.floor(totalSec / 86_400)
  const h = Math.floor((totalSec % 86_400) / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  if (d > 0) return h > 0 ? `${d} ${u.d} ${h} ${u.h}` : `${d} ${u.d}`
  if (h > 0) return m > 0 ? `${h} ${u.h} ${m} ${u.min}` : `${h} ${u.h}`
  if (m > 0) return s > 0 ? `${m} ${u.min} ${s} ${u.s}` : `${m} ${u.min}`
  return `${s} ${u.s}`
}
