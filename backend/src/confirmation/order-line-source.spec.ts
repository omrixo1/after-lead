import type { StoredOrderLine } from '../inventory/inventory.types'
import { carryLineSource, lineSourceFor, originalsOf } from './order-line-source'

const line = (variantId: string, productId: string, extra: Partial<StoredOrderLine> = {}): StoredOrderLine => ({
  title: variantId,
  quantity: 1,
  unitPrice: 10,
  variantId,
  productId,
  ...extra,
})

describe('order line source (Upsell / Cross-sell tag)', () => {
  const originals = [line('wax-1', 'wax')]

  it('same product as an original line = upsell, another product = cross_sell, unknown product = no tag', () => {
    expect(lineSourceFor('wax', originals)).toBe('upsell')
    expect(lineSourceFor('grip', originals)).toBe('cross_sell')
    expect(lineSourceFor(null, originals)).toBeUndefined()
  })

  it('originals: the stored originalLines, else the current lines the agent did not add', () => {
    expect(originalsOf([line('a', 'pa')], [line('b', 'pb')])).toEqual([line('a', 'pa')])
    expect(originalsOf(null, [line('a', 'pa'), line('c', 'pc', { source: 'cross_sell' })])).toEqual([line('a', 'pa')])
  })

  it('a full edit keeps the tag of the lines it keeps and tags the genuinely new ones', () => {
    const old = [line('wax-1', 'wax'), line('wax-2', 'wax', { source: 'upsell' }), line('grip-1', 'grip', { source: 'cross_sell' })]
    const next = carryLineSource(
      old,
      [
        { variantId: 'wax-1', productId: 'wax', quantity: 2 },
        { variantId: 'wax-2', productId: 'wax', quantity: 1 },
        { variantId: 'grip-1', productId: 'grip', quantity: 3 },
        { variantId: 'new-1', productId: 'new', quantity: 1 },
        { variantId: 'wax-3', productId: 'wax', quantity: 1 },
      ],
      originals,
    )
    expect(next.map((l) => l.source)).toEqual([undefined, 'upsell', 'cross_sell', 'cross_sell', 'upsell'])
  })
})
