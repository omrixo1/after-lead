export type AppLocale = 'fr' | 'en' | 'ar'

export function localeTag(locale: AppLocale): string {
  if (locale === 'ar') return 'ar-TN-u-ca-gregory-nu-latn'
  if (locale === 'en') return 'en-GB-u-ca-gregory-nu-latn'
  return 'fr-TN-u-ca-gregory-nu-latn'
}

export function formatDateTime(iso: string | Date, locale: AppLocale = 'fr'): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  if (Number.isNaN(d.getTime())) return '—'
  return new Intl.DateTimeFormat(localeTag(locale), {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(d)
}

export function formatDate(iso: string | Date, locale: AppLocale = 'fr'): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  if (Number.isNaN(d.getTime())) return '—'
  return new Intl.DateTimeFormat(localeTag(locale), { dateStyle: 'medium' }).format(d)
}
