import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '@/lib/i18n'
import {
  ALL_MERCHANT_NAV_GROUPS,
  assertMerchantNavUnique,
  filterNavByWms,
} from '@/lib/merchant-nav'

describe('merchant-nav', () => {
  it('rejette les ids, labelKeys (par groupe) et routes+wms en doublon', () => {
    expect(() => assertMerchantNavUnique()).not.toThrow()
  })

  it.each([false, true] as const)(
    'pas de route ni libellé FR/EN/AR en doublon parmi les entrées visibles (wms=%s)',
    (wmsEnabled) => {
      const routes = new Set<string>()
      const labelsByLocale: Record<'fr' | 'en' | 'ar', Set<string>> = {
        fr: new Set(),
        en: new Set(),
        ar: new Set(),
      }

      for (const group of ALL_MERCHANT_NAV_GROUPS) {
        for (const item of filterNavByWms([...group.items], wmsEnabled)) {
          expect(routes.has(item.to), `route en double: ${item.to}`).toBe(false)
          routes.add(item.to)

          for (const locale of ['fr', 'en', 'ar'] as const) {
            const label = translate(locale, item.labelKey as MessageKey)
            expect(
              labelsByLocale[locale].has(label),
              `libellé ${locale} en double: « ${label} » (${item.id})`,
            ).toBe(false)
            labelsByLocale[locale].add(label)
          }
        }
      }
    },
  )
})
