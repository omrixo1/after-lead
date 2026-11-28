import type { StoredOrderLine } from '../inventory/inventory.types'
import { carryLineSource, lineSourceFor, originalsOf, originalUnitsByProduct } from './order-line-source'

const line = (variantId: string, productId: string, extra: Partial<StoredOrderLine> = {}): StoredOrderLine => ({
  title: variantId,
  quantity: 1,
  unitPrice: 10,
  variantId,
  productId,
  ...extra,
})

describe('order line source (Upsell / Cross-sell tag)', () => {
  it('originals stored at ingest without a productId take it from the current line of the same variant (1 → 2 units = upsell)', () => {
    const stored = [{ title: 'Wax', quantity: 1, unitPrice: 10, variantId: 'wax-1' }] as StoredOrderLine[]
    const current = [line('wax-1', 'wax', { quantity: 2 })]
    const originals = originalsOf(stored, current)
    expect(originalUnitsByProduct(originals)).toEqual({ wax: 1 })
    expect(lineSourceFor('wax', originals, { units: 2, others: [] })).toBe('upsell')
    expect(lineSourceFor('wax', originals, { units: 1, others: [] })).toBeUndefined()
  })

  const originals = [line('wax-1', 'wax')]

  it('same product as an original line = upsell, another product = cross_sell, unknown product = no tag', () => {
    expect(lineSourceFor('wax', originals)).toBe('upsell')
    expect(lineSourceFor('grip', originals)).toBe('cross_sell')
    expect(lineSourceFor(null, originals)).toBeUndefined()
  })

  it('a product the customer ordered and the agent adds back = no tag; more units of it = upsell; other product = cross_sell', () => {
    const two = [line('wax-1', 'wax', { quantity: 2 })]
    // removed the original line, added "2 unités" again → just the original
    expect(lineSourceFor('wax', two, { units: 2, others: [] })).toBeUndefined()
    expect(lineSourceFor('wax', two, { units: 1, others: [] })).toBeUndefined()
    // original line still there + 1 more → upsell
    expect(lineSourceFor('wax', two, { units: 1, others: two })).toBe('upsell')
    // removed the original, added 3 units → more than ordered → upsell
    expect(lineSourceFor('wax', two, { units: 3, others: [] })).toBe('upsell')
    expect(lineSourceFor('grip', two, { units: 1, others: two })).toBe('cross_sell')
    expect(originalUnitsByProduct([...two, line('g', 'grip', { quantity: 3 })])).toEqual({ wax: 2, grip: 3 })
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
