import { availableOf } from './inventory.types'

describe('availableOf', () => {
  it('After Lead = onHand − reserved', () => {
    expect(availableOf({ onHand: 10, reserved: 3 }, false)).toBe(7)
  })
  it('Boutique = onHand', () => {
    expect(availableOf({ onHand: 10, reserved: 3 }, true)).toBe(10)
  })
})
