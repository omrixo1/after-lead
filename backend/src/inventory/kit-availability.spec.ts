import { kitAvailability } from './kit-availability'

describe('kitAvailability', () => {
  it('is min floor(available / qty) across components', () => {
    const r = kitAvailability([
      { variantId: 'a', qty: 2, available: 10, title: 'A' },
      { variantId: 'b', qty: 1, available: 3, title: 'B' },
      { variantId: 'c', qty: 3, available: 9, title: 'C' },
    ])
    // A → 5, B → 3, C → 3 → limited by B (or C)
    expect(r.kitsPossible).toBe(3)
    expect(r.limiting?.variantId).toBe('b')
    expect(r.limiting).toMatchObject({ available: 3, qty: 1, title: 'B' })
  })

  it('returns 0 with no components or empty stock', () => {
    expect(kitAvailability([]).kitsPossible).toBe(0)
    expect(
      kitAvailability([{ variantId: 'a', qty: 1, available: 0, title: 'A' }]).kitsPossible,
    ).toBe(0)
  })
})
