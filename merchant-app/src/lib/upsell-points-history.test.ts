import { describe, expect, it } from 'vitest'

import { amountStepTnd, formatAjoutLabel, formatUpsellPoints } from '@/lib/upsell-points-history'

const t = (key: string, vars?: Record<string, string | number>) => {
  if (!vars) return key
  return `${key}:${JSON.stringify(vars)}`
}

describe('upsell points history labels', () => {
  it('formats whole and fractional points', () => {
    expect(formatUpsellPoints(10)).toBe('10')
    expect(formatUpsellPoints(10.5)).toBe('10.5')
  })

  it('labels a quantity jump and a newly added product', () => {
    expect(
      formatAjoutLabel(
        {
          kind: 'QUANTITY_UPSELL',
          method: 'QUANTITY',
          beforeQty: 1,
          afterQty: 3,
          productTitle: 'Gélules',
          addedValueTnd: 80,
          fixed: false,
        },
        t as never,
      ),
    ).toContain('upsell.me.ajout.qtyNamed')
    expect(
      formatAjoutLabel(
        {
          kind: 'QUANTITY_UPSELL',
          method: 'QUANTITY',
          beforeQty: 0,
          afterQty: 1,
          productTitle: 'Gel',
          addedValueTnd: 20,
          fixed: false,
        },
        t as never,
      ),
    ).toContain('upsell.me.ajout.added')
  })

  it('converts points-per-TND into TND per point step', () => {
    expect(amountStepTnd(0.1)).toBe(10)
  })
})
