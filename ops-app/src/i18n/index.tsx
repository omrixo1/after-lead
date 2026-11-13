import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

import { OPS_MESSAGES, type MessageKey, type OpsLocale } from './messages'

export type { MessageKey, OpsLocale }

export function translate(
  locale: OpsLocale,
  key: MessageKey,
  vars?: Record<string, string | number>,
): string {
  const template = OPS_MESSAGES[locale][key] ?? OPS_MESSAGES.fr[key] ?? key
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m))
}

export function isRtl(locale: OpsLocale): boolean {
  return locale === 'ar'
}

type I18nValue = {
  locale: OpsLocale
  rtl: boolean
  setLocale: (l: OpsLocale) => void
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nValue | null>(null)

export function I18nProvider({ children, initial = 'fr' }: { children: ReactNode; initial?: OpsLocale }) {
  const [locale, setLocale] = useState<OpsLocale>(initial)
  const t = useCallback<I18nValue['t']>((key, vars) => translate(locale, key, vars), [locale])
  const value = useMemo(() => ({ locale, rtl: isRtl(locale), setLocale, t }), [locale, t])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n outside I18nProvider')
  return ctx
}
