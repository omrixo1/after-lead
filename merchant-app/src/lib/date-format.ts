import { readCachedLocale, type AppLocale } from '@/lib/locale-preferences'

/** Système de numération choisi par l’utilisateur (latins par défaut). */
export type AppNumberingSystem = 'latn' | 'arab'

/**
 * Locale de date de l’application : calendrier **grégorien forcé** dans
 * toutes les langues (jamais de date hégirienne, y compris en arabe) et
 * chiffres latins par défaut — les chiffres arabes ne sont utilisés que
 * sur choix explicite (`numbering: 'arab'`). Horloge 24 h partout
 * (`hc-h23` : CLDR `fr-TN` / `ar-TN` affichent sinon AM/PM).
 */
export function appDateLocale(
  locale: AppLocale,
  numbering: AppNumberingSystem = 'latn',
): string {
  switch (locale) {
    case 'ar':
      return numbering === 'arab'
        ? 'ar-TN-u-ca-gregory-hc-h23-nu-arab'
        : 'ar-TN-u-ca-gregory-hc-h23-nu-latn'
    case 'en':
      return 'en-GB-u-ca-gregory-hc-h23-nu-latn'
    default:
      return 'fr-TN-u-ca-gregory-hc-h23-nu-latn'
  }
}

export const TUNIS_TIME_ZONE = 'Africa/Tunis'

/** Locale de date pour la langue actuellement choisie dans l’application. */
export function currentAppDateLocale(numbering?: AppNumberingSystem): string {
  // Chiffres arabes uniquement si l’utilisateur les a choisis (Réglages →
  // Apparence) et que la langue est l’arabe ; sinon chiffres latins.
  let effective: AppNumberingSystem = numbering ?? 'latn'
  if (!numbering && typeof document !== 'undefined') {
    if (
      readCachedLocale() === 'ar' &&
      document.documentElement.dataset.numerals === 'arab'
    ) {
      effective = 'arab'
    }
  }
  return appDateLocale(readCachedLocale(), effective)
}

function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value == null || value === '') return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Calendar date only (« 28 nov. »), without time. */
export function formatAppDateShort(value: string | number | Date | null | undefined): string {
  const d = toDate(value)
  return d
    ? d.toLocaleString(currentAppDateLocale(), { day: 'numeric', month: 'short' })
    : '—'
}

/** Date + time without seconds (« 12 nov. 2026, 14:05 »), in the user's language and numerals. */
export function formatAppDateTime(value: string | number | Date | null | undefined): string {
  const d = toDate(value)
  return d ? d.toLocaleString(currentAppDateLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : '—'
}

/** Calendar date with year (« 3 déc. 2026 »). */
export function formatAppDateMedium(value: string | number | Date | null | undefined): string {
  const d = toDate(value)
  return d
    ? d.toLocaleDateString(currentAppDateLocale(), {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—'
}

/**
 * Spoken date + time for tooltips (« 3 déc. 2026 à 18:09 » / « 3 Dec 2026 at 18:09 »).
 * Always 24 h via {@link appDateLocale}.
 */
export function formatAppDateTimeAt(value: string | number | Date | null | undefined): string {
  const d = toDate(value)
  if (!d) return '—'
  const date = formatAppDateMedium(d)
  const time = formatAppTime(d)
  const locale = readCachedLocale()
  if (locale === 'en') return `${date} at ${time}`
  if (locale === 'ar') return `${date} في ${time}`
  return `${date} à ${time}`
}

/** Time of day without seconds (« 14:05 »). */
export function formatAppTime(value: string | number | Date | null | undefined): string {
  const d = toDate(value)
  return d ? d.toLocaleTimeString(currentAppDateLocale(), { timeStyle: 'short' }) : '—'
}
