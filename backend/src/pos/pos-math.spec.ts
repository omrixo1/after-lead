import { computeChangeDue, computePosDiscount } from './pos-math'

describe('pos-math', () => {
  it('remise montant plafonnée au sous-total', () => {
    expect(computePosDiscount(100, 'amount', 25)).toEqual({
      discountAmount: 25,
      total: 75,
    })
    expect(computePosDiscount(40, 'amount', 100)).toEqual({
      discountAmount: 40,
      total: 0,
    })
  })

  it('remise pourcentage', () => {
    expect(computePosDiscount(200, 'percent', 10)).toEqual({
      discountAmount: 20,
      total: 180,
    })
    expect(computePosDiscount(50, 'percent', 100)).toEqual({
      discountAmount: 50,
      total: 0,
    })
  })

  it('sans remise', () => {
    expect(computePosDiscount(33.333, null, null)).toEqual({
      discountAmount: 0,
      total: 33.333,
    })
  })

  it('monnaie rendue', () => {
    expect(computeChangeDue(47.5, 50)).toBe(2.5)
    expect(computeChangeDue(100, 80)).toBe(0)
  })
})
