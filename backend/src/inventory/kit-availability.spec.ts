import {
  kitAvailability,
  kitsPossibleForComponents,
  levelAvailableUnits,
  sumAvailableUnits,
} from './kit-availability'

describe('kitAvailability', () => {
  it('takes the min floor(available ÷ qty) and reports the limiting component', () => {
    const r = kitAvailability([
      { variantId: 'a', qty: 2, available: 10, title: 'A' },
      { variantId: 'b', qty: 3, available: 10, title: 'B' },
    ])
    expect(r.kitsPossible).toBe(3)
    expect(r.limiting).toEqual({ variantId: 'b', title: 'B', available: 10, qty: 3 })
  })

  it('returns 0 for empty / zero stock', () => {
    expect(kitAvailability([]).kitsPossible).toBe(0)
    expect(
      kitAvailability([{ variantId: 'a', qty: 1, available: 0, title: 'A' }]).kitsPossible,
    ).toBe(0)
  })

  it('levelAvailableUnits is onHand − reserved (≥ 0)', () => {
    expect(levelAvailableUnits({ onHand: 10, reserved: 3 })).toBe(7)
    expect(levelAvailableUnits({ onHand: 2, reserved: 5 })).toBe(0)
    expect(sumAvailableUnits([
      { onHand: 10, reserved: 3 },
      { onHand: 4, reserved: 1 },
    ])).toBe(10)
  })

  it('kitsPossibleForComponents matches kitAvailability for the same free map', () => {
    const free = new Map([
      ['a', 10],
      ['b', 10],
    ])
    const viaHelper = kitsPossibleForComponents(
      [
        { variantId: 'a', qty: 2, title: 'A' },
        { variantId: 'b', qty: 3, title: 'B' },
      ],
      free,
    )
    const direct = kitAvailability([
      { variantId: 'a', qty: 2, available: 10, title: 'A' },
      { variantId: 'b', qty: 3, available: 10, title: 'B' },
    ])
    expect(viaHelper).toEqual(direct)
  })
})
