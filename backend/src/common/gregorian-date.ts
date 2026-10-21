/**
 * Locale de date côté serveur (PDF, étiquettes, bordereaux) : calendrier
 * grégorien et chiffres latins forcés — jamais de date hégirienne.
 */
export const GREGORIAN_DATE_LOCALE = 'fr-TN-u-ca-gregory-nu-latn'

export function formatGregorianDate(
  date: Date,
  options?: Intl.DateTimeFormatOptions,
): string {
  return date.toLocaleDateString(GREGORIAN_DATE_LOCALE, options)
}

export function formatGregorianDateTime(
  date: Date,
  options?: Intl.DateTimeFormatOptions,
): string {
  return date.toLocaleString(GREGORIAN_DATE_LOCALE, options)
}
