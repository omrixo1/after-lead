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

/** Locale de date pour la langue actuellement choisie dans l’application. */
export function currentAppDateLocale(numbering: AppNumberingSystem = 'latn'): string {
  return appDateLocale(readCachedLocale(), numbering)
}
