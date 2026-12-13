import {
  computeOffer,
  lineDiscountAmount,
  linePackDisplay,
  matchLineOffer,
  offerDelta,
  type OfferChoice,
} from '@afterlead/shared'

import { offerSizesOf } from './offer-sizes'

describe('quantity offers pricing', () => {
  const unit = 24.95
  const x2 = computeOffer(unit, { units: 2, price: null, discountPct: 20 })
  const x3 = computeOffer(unit, { units: 3, price: null, discountPct: 30 })

  it('×2 = −20 % → 39.920, ×3 = −30 % → 52.390 (discount rounded half-up to the centime)', () => {
    expect(x2).toMatchObject({ gross: 49.9, discountAmount: 9.98, price: 39.92 })
    expect(x3).toMatchObject({ gross: 74.85, discountAmount: 22.46, price: 52.39 })
  })

  it('the stored % reproduces the discount to the millime (order totals use it)', () => {
    expect(lineDiscountAmount({ quantity: 2, unitPrice: unit }, x2.discountPct)).toBe(9.98)
    expect(lineDiscountAmount({ quantity: 3, unitPrice: unit }, x3.discountPct)).toBe(22.46)
  })

  it('upsell delta 2 → 3 units = +12.470', () => {
    expect(offerDelta({ quantity: 2, unitPrice: unit, discountPct: x2.discountPct }, x3)).toBe(12.47)
  })

  it('a fixed price wins over the %', () => {
    expect(computeOffer(10, { units: 3, price: 21, discountPct: 50 })).toMatchObject({ price: 21, fixed: true })
  })

  it('channel line: matches an offer or is the shop offer; no discount = plain', () => {
    const offers = [computeOffer(unit, { units: 1, price: null, discountPct: null }), x2, x3]
    expect(matchLineOffer({ quantity: 2, unitPrice: unit, discountPct: x2.discountPct }, offers).kind).toBe('OFFER')
    expect(matchLineOffer({ quantity: 2, unitPrice: unit, discountPct: 15 }, offers).kind).toBe('SHOP')
    expect(matchLineOffer({ quantity: 2, unitPrice: unit, discountPct: 0 }, offers).kind).toBe('PLAIN')
    expect(matchLineOffer({ quantity: 1, unitPrice: unit, discountPct: 0 }, offers).kind).toBe('OFFER')
  })

  it('linePackDisplay: VariantOffer override → Pack ×N; default/SHOP → ×N + %', () => {
    const defaults: OfferChoice[] = [
      { ...computeOffer(unit, { units: 1, price: null, discountPct: null }), source: 'base' },
      { ...x2, source: 'default' },
      { ...x3, source: 'default' },
    ]
    // Workspace ×3 −30 % (no product VariantOffer)
    expect(
      linePackDisplay({ quantity: 3, unitPrice: unit, discountPct: x3.discountPct }, defaults),
    ).toEqual({ packN: null, qtyN: 3, discountPct: x3.discountPct })
    // Product VariantOffer override ×2
    const override2 = { ...x2, source: 'override' as const }
    expect(
      linePackDisplay({ quantity: 2, unitPrice: unit, discountPct: x2.discountPct }, [
        defaults[0]!,
        override2,
        { ...x3, source: 'default' },
      ]),
    ).toEqual({ packN: 2, qtyN: null, discountPct: x2.discountPct })
    // Channel sold-as-N
    expect(linePackDisplay({ quantity: 6, unitPrice: unit, unitsPerItem: 3, discountPct: 0 }, [])).toEqual({
      packN: 3,
      qtyN: null,
      discountPct: null,
    })
    // Shop discount matching no offer
    expect(linePackDisplay({ quantity: 3, unitPrice: unit, discountPct: 15 }, defaults)).toEqual({
      packN: null,
      qtyN: 3,
      discountPct: 15,
    })
  })
})

describe('offers exist only where configured', () => {
  const prismaWith = (own: Array<{ variantId: string; units: number }>, defaults: Array<{ units: number }>) =>
    ({
      variantOffer: { findMany: jest.fn().mockResolvedValue(own) },
      tenantOfferDefault: { findMany: jest.fn().mockResolvedValue(defaults) },
    }) as never

  it('a workspace with nothing configured offers « Unité » only (no built-in ×2 / ×3 discounts)', async () => {
    const sizes = await offerSizesOf(prismaWith([], []), 't1', ['v1', 'v2'])
    expect(sizes.get('v1')).toEqual([1])
    expect(sizes.get('v2')).toEqual([1])
  })

  it('a product offer shows on that product only; an explicit workspace default shows on all', async () => {
    const own = await offerSizesOf(prismaWith([{ variantId: 'v1', units: 2 }], []), 't1', ['v1', 'v2'])
    expect(own.get('v1')).toEqual([1, 2])
    expect(own.get('v2')).toEqual([1])
    const ws = await offerSizesOf(prismaWith([], [{ units: 3 }]), 't1', ['v1', 'v2'])
    expect(ws.get('v1')).toEqual([1, 3])
    expect(ws.get('v2')).toEqual([1, 3])
  })
})
