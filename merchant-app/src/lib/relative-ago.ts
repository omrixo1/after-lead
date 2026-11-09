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

  const loc = locale.startsWith('ar') ? 'ar' : locale.startsWith('en') ? 'en' : 'fr'

  if (loc === 'fr') {
    if (secs < 60) return 'à l’instant'
    if (mins < 60) return `il y a ${mins} min`
    if (hours < 48) return `il y a ${hours} h`
    return `il y a ${Math.max(1, days)} j`
  }

  if (loc === 'ar') {
    if (secs < 60) return 'الآن'
    if (mins < 60) return `منذ ${mins} د`
    if (hours < 48) return `منذ ${hours} س`
    return `منذ ${Math.max(1, days)} ي`
  }

  if (secs < 60) return 'just now'
  if (mins < 60) return `${mins} min ago`
  if (hours < 48) return `${hours} h ago`
  return `${Math.max(1, days)} d ago`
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
