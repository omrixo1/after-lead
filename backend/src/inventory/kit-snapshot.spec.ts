import { kitComponentId, lineKitComponents, snapshotFromCatalog } from './kit-snapshot'

describe('kit snapshot helpers', () => {
  it('reads componentVariantId and falls back to variantId', () => {
    expect(kitComponentId({ componentVariantId: 'c1', variantId: 'old' })).toBe('c1')
    expect(kitComponentId({ variantId: 'old' })).toBe('old')
  })

  it('normalizes stored line components and drops zero qty', () => {
    expect(
      lineKitComponents({
        bundleComponents: [
          { variantId: 'a', qty: 2, title: 'A', unitCost: 1.5 },
          { componentVariantId: 'b', variantId: 'b', qty: 0 },
        ],
      }),
    ).toEqual([
      { variantId: 'a', componentVariantId: 'a', qty: 2, title: 'A', unitCost: 1.5, free: false },
    ])
  })

  it('writes both ids plus unit cost', () => {
    expect(snapshotFromCatalog([{ componentVariantId: 'x', qty: 2, title: 'Wax', unitCost: 3, free: true }])).toEqual([
      { variantId: 'x', componentVariantId: 'x', qty: 2, title: 'Wax', unitCost: 3, free: true },
    ])
  })
})
