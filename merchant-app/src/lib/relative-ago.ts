import { translate } from '@/lib/i18n'
import type { AppLocale } from '@/lib/locale-preferences'

/**
 * Format relatif partagé : « à l’instant » / « il y a N min|h|j ».
 * s < 60 → instant ; puis minutes, heures, jours.
 */
export function formatRelativeAgo(
  fromMs: number,
  locale: AppLocale | string = 'fr',
  nowMs = Date.now(),
): string {
  const diff = Math.max(0, nowMs - fromMs)
  const secs = Math.floor(diff / 1000)
  const mins = Math.floor(diff / 60_000)
  const hours = Math.floor(diff / 3_600_000)
  const days = Math.floor(diff / 86_400_000)

  const loc: AppLocale = locale.startsWith('ar') ? 'ar' : locale.startsWith('en') ? 'en' : 'fr'

  if (secs < 60) return translate(loc, 'relativeAgo.now')
  if (mins < 60) return translate(loc, 'relativeAgo.minutes', { n: mins })
  if (hours < 48) return translate(loc, 'relativeAgo.hours', { n: hours })
  return translate(loc, 'relativeAgo.days', { n: Math.max(1, days) })
}

export function formatRelativeAgoIso(
  iso: string,
  locale: AppLocale | string = 'fr',
  nowMs = Date.now(),
): string {
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return '—'
  return formatRelativeAgo(t, locale, nowMs)
}
