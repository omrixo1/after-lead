import { availableOf } from './inventory.types'

describe('availableOf', () => {
  it('After Lead = onHand − reserved', () => {
    expect(availableOf({ onHand: 10, reserved: 3 }, false)).toBe(7)
  })
  it('Boutique = stock boutique − nos réservations confirmées non expédiées', () => {
    expect(availableOf({ onHand: 10, reserved: 3 }, true)).toBe(7)
  })
})
