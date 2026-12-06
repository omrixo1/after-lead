import { describe, expect, it } from 'vitest'

import { foldOpenPayload, splitUnfinishedPeriod } from '@/components/charts/chart-unfinished'

const hourly = Array.from({ length: 6 }, (_, h) => ({
  day: new Date(Date.UTC(2026, 11, 6, h)).toISOString(),
  orders: h + 1,
  ordersPrev: 10,
}))

describe('splitUnfinishedPeriod', () => {
  it('stops the solid line before the current hour and draws a dotted segment into it', () => {
    const now = Date.UTC(2026, 11, 6, 3, 30)
    const split = splitUnfinishedPeriod(hourly, 'day', ['orders'], now)
    expect(split?.openKeys).toEqual(['orders__open'])
    const rows = split!.data
    expect(rows.map((r) => r.orders)).toEqual([1, 2, 3, null, null, null])
    expect(rows.map((r) => r.orders__open)).toEqual([undefined, undefined, 3, 4, null, null])
    expect(rows.map((r) => r.ordersPrev)).toEqual([10, 10, 10, 10, 10, 10])
  })

  it('handles daily buckets (local days)', () => {
    const days = ['2026-12-04', '2026-12-05', '2026-12-06'].map((day, i) => ({ day, n: i }))
    const split = splitUnfinishedPeriod(days, 'day', ['n'], new Date(2026, 11, 6, 15).getTime())
    expect(split!.data.map((r) => r.n)).toEqual([0, 1, null])
    expect(split!.data.map((r) => r.n__open)).toEqual([undefined, 1, 2])
  })

  it('leaves finished periods and non-time axes untouched', () => {
    expect(splitUnfinishedPeriod(hourly, 'day', ['orders'], Date.UTC(2026, 11, 8))).toBeNull()
    expect(splitUnfinishedPeriod(hourly, 'day', ['orders'], Date.UTC(2026, 11, 6, 0, 10))).toBeNull()
    expect(splitUnfinishedPeriod([{ m: '2026-11' }, { m: '2026-12' }], 'm', ['n'], Date.now())).toBeNull()
  })
})

describe('foldOpenPayload', () => {
  it('maps the dotted segment back to its series so the tooltip shows the current value', () => {
    const folded = foldOpenPayload([
      { dataKey: 'orders', value: null as unknown as number },
      { dataKey: 'orders__open', value: 4 },
      { dataKey: 'ordersPrev', value: 10 },
    ])
    expect(folded).toEqual([
      { dataKey: 'orders', value: 4 },
      { dataKey: 'ordersPrev', value: 10 },
    ])
  })
})
