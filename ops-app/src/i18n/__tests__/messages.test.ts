import { translate } from '..'
import { OPS_MESSAGES } from '../messages'

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

describe('ops-app i18n', () => {
  const keys = Object.keys(OPS_MESSAGES.fr).sort()

  it.each(['en', 'ar'] as const)('%s has exactly the FR keys', (locale) => {
    expect(Object.keys(OPS_MESSAGES[locale]).sort()).toEqual(keys)
  })

  it.each(['en', 'ar'] as const)('%s keeps the same placeholders and no empty strings', (locale) => {
    for (const key of keys) {
      const k = key as keyof typeof OPS_MESSAGES.fr
      expect(OPS_MESSAGES[locale][k].trim()).not.toBe('')
      expect([key, placeholders(OPS_MESSAGES[locale][k])]).toEqual([key, placeholders(OPS_MESSAGES.fr[k])])
    }
  })

  it('interpolates variables', () => {
    expect(translate('en', 'scanner.count', { count: 3, dupes: 1 })).toBe('3 scans · 1 duplicates ignored')
    expect(translate('ar', 'env.apiHost', { host: '10.0.2.2' })).toBe('الخادم: 10.0.2.2')
  })
})
