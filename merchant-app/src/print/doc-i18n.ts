import { appDateLocale } from '@/lib/date-format'
import { governorateLabel } from '@/lib/governorate-labels'
import { translate, type MessageKey } from '@/lib/i18n'
import { normalizeAppLocale, type AppLocale } from '@/lib/locale-preferences'

/** Language of printed documents (workspace setting), independent of the UI language. */
export type DocLocale = AppLocale

type DocKey = Extract<MessageKey, `printDoc.${string}`>

export function docLocale(value: string | null | undefined): DocLocale {
  return normalizeAppLocale(value)
}

export function docText(locale: DocLocale, key: DocKey, vars?: Record<string, string | number>): string {
  return translate(locale, key, vars)
}

export function docDir(locale: DocLocale): 'rtl' | 'ltr' {
  return locale === 'ar' ? 'rtl' : 'ltr'
}

/** Latin digits in every language (carriers and customers read the same numbers). */
export function docNumberLocale(locale: DocLocale): string {
  return locale === 'en' ? 'en-US' : 'fr-TN'
}

/** Keeps phone numbers and amounts in reading order inside right-to-left documents. */
export function docLtr(value: string): string {
  return value ? `\u2066${value}\u2069` : value
}

export function docDate(locale: DocLocale, iso: string): string {
  return new Date(iso).toLocaleDateString(appDateLocale(locale))
}

export function docDateTime(locale: DocLocale, iso: string): string {
  return new Date(iso).toLocaleString(appDateLocale(locale))
}

export function docGovernorate(locale: DocLocale, value: string | null | undefined): string {
  return governorateLabel(value, locale)
}
