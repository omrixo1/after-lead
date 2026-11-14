import { expandPackReturn } from './pack-returns'

describe('expandPackReturn', () => {
  const comps = [
    { variantId: 'serum', qty: 2, title: 'Sérum' },
    { variantId: 'creme', qty: 1, title: 'Crème' },
  ]

  it('expands whole pack × line qty', () => {
    expect(expandPackReturn({ orderLineQty: 2, components: comps, mode: 'whole' })).toEqual([
      { variantId: 'serum', qty: 4, title: 'Sérum' },
      { variantId: 'creme', qty: 2, title: 'Crème' },
    ])
  })

  it('caps partial selections to pack contents', () => {
    expect(
      expandPackReturn({
        orderLineQty: 1,
        components: comps,
        mode: 'partial',
        selected: [
          { variantId: 'serum', qty: 99 },
          { variantId: 'unknown', qty: 1 },
        ],
      }),
    ).toEqual([{ variantId: 'serum', qty: 2, title: 'Sérum' }])
  })
})
