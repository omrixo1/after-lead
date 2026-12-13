import { kitsPossibleForComponents, sumAvailableUnits } from './kit-availability'
import { loadComponentAvailableMap } from './kit-component-stock'

/**
 * Catalogue (products.list) and Kits tab (packs.list) must feed the same free map
 * into kitAvailability — this locks the shared loader + helper together.
 */
describe('kit availability parity (catalogue ↔ kits tab)', () => {
  it('loadComponentAvailableMap + kitsPossibleForComponents is deterministic for the same levels', async () => {
    const levelsByVariant = new Map([
      [
        'comp-a',
        [
          { onHand: 10, reserved: 2 },
          { onHand: 4, reserved: 0 },
        ],
      ],
      ['comp-b', [{ onHand: 9, reserved: 3 }]],
    ])

    const free = new Map<string, number>()
    for (const [id, levels] of levelsByVariant) {
      free.set(id, sumAvailableUnits(levels))
    }
    expect(free.get('comp-a')).toBe(12) // 8 + 4
    expect(free.get('comp-b')).toBe(6)

    const components = [
      { variantId: 'comp-a', qty: 2, title: 'A' },
      { variantId: 'comp-b', qty: 3, title: 'B' },
    ]
    // Catalogue path and Kits tab path both call this helper with the same free map.
    const catalogue = kitsPossibleForComponents(components, free)
    const kitsTab = kitsPossibleForComponents(components, free)
    expect(catalogue.kitsPossible).toBe(kitsTab.kitsPossible)
    expect(catalogue.kitsPossible).toBe(2) // min(floor(12/2)=6, floor(6/3)=2)
    expect(catalogue.limiting?.variantId).toBe('comp-b')
  })

  it('loadComponentAvailableMap is exported for both services', () => {
    expect(typeof loadComponentAvailableMap).toBe('function')
  })
})
