import { describe, expect, it } from 'vitest'

import type { PrepackStockItem } from '@/lib/wms-handout-api'

import { groupPrepackStock, unpackSummary } from './PrepackStockPanel'
import { readyParcelCount } from './ready-parcel-count'

const item = (variantId: string, title: string, qty: number, free: number, reserved: number): PrepackStockItem =>
  ({
    warehouse: { id: 'w1', name: 'Main' },
    template: {
      id: `t-${variantId}-${qty}`,
      name: `${title} × ${qty}`,
      packQty: qty,
      lines: [{ variantId, qty, variant: { title } }],
    },
    parcels: free + reserved,
    free,
    reserved,
  }) as unknown as PrepackStockItem

describe('ready parcel counter', () => {
  it('matches the Colis prêts table total', () => {
    const items = [item('a', 'Ski Wax', 1, 3, 1), item('b', 'Gloves', 3, 1, 1)]
    expect(readyParcelCount(items)).toBe(6)
  })
})

describe('groupPrepackStock', () => {
  it('builds one row per product and one column per size (offers included)', () => {
    const items = [item('a', 'Ski Wax', 1, 3, 1), item('a', 'Ski Wax', 2, 2, 0), item('b', 'Gloves', 3, 1, 1)]
    const g = groupPrepackStock(items, [{ variantId: 'a', sizes: [1, 2, 3, 4] }])
    expect(g.sizes).toEqual([1, 2, 3, 4])
    expect(g.rows.map((r) => r.product)).toEqual(['Gloves', 'Ski Wax'])
    const wax = g.rows.find((r) => r.product === 'Ski Wax')!
    expect(wax.cells.get(1)?.free).toBe(3)
    expect(wax.cells.get(4)).toBeUndefined()
  })

  it('always shows Unité even when only packs are in stock', () => {
    expect(groupPrepackStock([item('b', 'Gloves', 3, 1, 0)]).sizes).toEqual([1, 3])
  })
})

describe('unpackSummary', () => {
  const t = (key: string, vars?: Record<string, string | number>) =>
    ({
      'wmsHandout.bag.unit': 'Unité',
      'wmsHandout.bag.short': `×${vars?.n}`,
      'wmsHandout.unpack.bags.one': `${vars?.n} sac`,
      'wmsHandout.unpack.bags.other': `${vars?.n} sacs`,
      'wmsHandout.unpack.units.one': `${vars?.n} unité en vrac`,
      'wmsHandout.unpack.units.other': `${vars?.n} unités en vrac`,
    })[key] ?? key

  it('spells out what unpacking does', () => {
    expect(unpackSummary(t as never, 2, 2)).toBe('2 sacs ×2 → 4 unités en vrac')
    expect(unpackSummary(t as never, 1, 1)).toBe('1 sac Unité → 1 unité en vrac')
  })
})
