import { describe, expect, it } from 'vitest'

import { kitVariantComposition } from './kit-composition'

describe('kit variant composition', () => {
  it('shows product names, never Default Title', () => {
    expect(
      kitVariantComposition([
        {
          qty: 1,
          componentVariantId: 'g',
          componentVariant: { id: 'g', title: 'Default Title', sku: null, product: { title: 'Gélules' } },
        },
        {
          qty: 1,
          componentVariantId: 'l',
          componentVariant: { id: 'l', title: 'Default Title', sku: null, product: { title: 'Gel' } },
        },
      ]),
    ).toBe('1× Gélules + 1× Gel')
  })
})
