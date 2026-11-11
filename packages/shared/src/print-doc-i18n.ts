import type { AppLocale } from './date.js'
import { governorateLabel } from './governorates.js'
import { PRINT_DOC_I18N } from './print-doc-messages.js'

/** Language of printed documents (workspace setting), independent of the UI language. */
export type DocLocale = AppLocale

export type PrintDocKey = keyof (typeof PRINT_DOC_I18N)['fr']

export function docLocale(value: string | null | undefined): DocLocale {
  return value === 'en' || value === 'ar' ? value : 'fr'
}

export function docText(locale: DocLocale, key: PrintDocKey, vars?: Record<string, string | number>): string {
  const template: string = PRINT_DOC_I18N[locale][key] ?? PRINT_DOC_I18N.fr[key]
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ''))
}

export function docDir(locale: DocLocale): 'rtl' | 'ltr' {
  return locale === 'ar' ? 'rtl' : 'ltr'
}

/** Latin digits in every language (carriers and customers read the same numbers). */
export function docNumberLocale(locale: DocLocale): string {
  return locale === 'en' ? 'en-US' : 'fr-TN'
}

/** Gregorian calendar and Latin digits in every language. */
function docDateLocale(locale: DocLocale): string {
  if (locale === 'ar') return 'ar-TN-u-ca-gregory-nu-latn'
  if (locale === 'en') return 'en-GB-u-ca-gregory-nu-latn'
  return 'fr-TN-u-ca-gregory-nu-latn'
}

/** Keeps phone numbers and amounts in reading order inside right-to-left documents. */
export function docLtr(value: string): string {
  return value ? `\u2066${value}\u2069` : value
}

/** `timeZone` is for server-side rendering; the browser uses its own zone when omitted. */
export function docDate(locale: DocLocale, iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleDateString(docDateLocale(locale), timeZone ? { timeZone } : undefined)
}

/** 24-hour clock in every language (CLDR `fr-TN` defaults to AM/PM). */
export function docDateTime(locale: DocLocale, iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleString(docDateLocale(locale), { hourCycle: 'h23', ...(timeZone ? { timeZone } : {}) })
}

export function docGovernorate(locale: DocLocale, value: string | null | undefined): string {
  return governorateLabel(value, locale)
}
