import { readCachedLocale, type AppLocale } from '@/lib/locale-preferences'

/** Système de numération choisi par l’utilisateur (latins par défaut). */
export type AppNumberingSystem = 'latn' | 'arab'

/**
 * Locale de date de l’application : calendrier **grégorien forcé** dans
 * toutes les langues (jamais de date hégirienne, y compris en arabe) et
 * chiffres latins par défaut — les chiffres arabes ne sont utilisés que
 * sur choix explicite (`numbering: 'arab'`).
 */
export function appDateLocale(
  locale: AppLocale,
  numbering: AppNumberingSystem = 'latn',
): string {
  switch (locale) {
    case 'ar':
      return numbering === 'arab'
        ? 'ar-TN-u-ca-gregory-nu-arab'
        : 'ar-TN-u-ca-gregory-nu-latn'
    case 'en':
      return 'en-GB-u-ca-gregory-nu-latn'
    default:
      return 'fr-TN-u-ca-gregory-nu-latn'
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
