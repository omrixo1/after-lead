import { lineUnitDemands, MERGE_SAME_VARIANT_LINES, packFormatSizesOf } from './pack-format-sizes'

function fakePrisma(data: {
  defaults?: number[]
  offers?: Array<{ variantId: string; units: number }>
  legacy?: Array<{ componentVariantId: string; qty: number }>
  channel?: Array<{ variantId: string; unitsPerItem: number }>
}) {
  return {
    tenantOfferDefault: { findMany: async () => (data.defaults ?? []).map((units) => ({ units })) },
    variantOffer: { findMany: async () => data.offers ?? [] },
    bundleComponent: { findMany: async () => data.legacy ?? [] },
    productMapping: { findMany: async () => data.channel ?? [] },
  } as unknown as Parameters<typeof packFormatSizesOf>[0]
}

describe('packFormatSizesOf', () => {
  it('is « Unité » only when the product has no confirmed offer', async () => {
    const sizes = await packFormatSizesOf(fakePrisma({}), 't', ['a'])
    expect(sizes.get('a')).toEqual([1])
  })

  it('adds the workspace defaults, the product offers, legacy « 2 pièces » variants and channel multipliers', async () => {
    const sizes = await packFormatSizesOf(
      fakePrisma({
        defaults: [3],
        offers: [{ variantId: 'a', units: 2 }],
        legacy: [{ componentVariantId: 'b', qty: 4 }],
        channel: [{ variantId: 'b', unitsPerItem: 2 }],
      }),
      't',
      ['a', 'b'],
    )
    expect(sizes.get('a')).toEqual([1, 2, 3])
    expect(sizes.get('b')).toEqual([1, 2, 3, 4])
  })

  it('ignores out-of-range sizes', async () => {
    const sizes = await packFormatSizesOf(fakePrisma({ channel: [{ variantId: 'a', unitsPerItem: 500 }] }), 't', ['a'])
    expect(sizes.get('a')).toEqual([1])
  })
})

describe('lineUnitDemands', () => {
  const lines = [
    { variantId: 'wax', units: 2 },
    { variantId: 'other', units: 1 },
    { variantId: 'wax', units: 1 },
  ]

  it('keeps one demand per line by default (a ×2 line + a ×1 line → a ×2 bag + a ×1 bag)', () => {
    expect(MERGE_SAME_VARIANT_LINES).toBe(false)
    expect(lineUnitDemands(lines)).toEqual(lines)
  })

  it('sums the same product at its first line when the merge rule is on', () => {
    expect(lineUnitDemands(lines, true)).toEqual([
      { variantId: 'wax', units: 3 },
      { variantId: 'other', units: 1 },
    ])
  })

  it('drops empty lines', () => {
    expect(lineUnitDemands([{ variantId: 'a', units: 0 }, { variantId: '', units: 2 }])).toEqual([])
  })
})
