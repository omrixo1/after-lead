import { computeOffer, lineDiscountAmount, matchLineOffer, offerDelta } from '@afterlead/shared'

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
})
