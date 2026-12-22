import {
  describeLedgerAjout,
  quantitySteps,
  resolveHistoryRange,
  tunisDayEndExclusive,
  tunisDayStart,
} from './upsell-points.history'

describe('upsell points agent history helpers', () => {
  it('defaults to the Tunis calendar month', () => {
    const range = resolveHistoryRange(undefined, undefined, new Date('2026-12-22T10:00:00+01:00'))
    expect(range.from).toBe('2026-12-01')
    expect(range.to).toBe('2026-12-22')
    expect(range.start.toISOString()).toBe(tunisDayStart('2026-12-01').toISOString())
    expect(range.endExclusive.toISOString()).toBe(tunisDayEndExclusive('2026-12-22').toISOString())
  })

  it('builds quantity steps from live levels', () => {
    expect(
      quantitySteps(
        [
          { units: 1, points: 0 },
          { units: 2, points: 5 },
          { units: 3, points: 10 },
        ],
        null,
      ),
    ).toEqual([
      { from: 1, to: 2, points: 5 },
      { from: 2, to: 3, points: 5 },
      { from: 3, to: null, points: 5 },
    ])
  })

  it('labels a quantity jump and a newly added product', () => {
    const lines = [
      { variantId: 'v1', productId: 'p1', title: 'Gélules', quantity: 3, unitPrice: 40 },
      { variantId: 'v2', productId: 'p2', title: 'Gel', quantity: 1, unitPrice: 20 },
    ]
    expect(
      describeLedgerAjout({
        kind: 'QUANTITY_UPSELL',
        addedValueTnd: 80,
        meta: { method: 'QUANTITY', key: 'v:v1', productId: 'p1', beforeQty: 1, afterQty: 3 },
        lines,
      }),
    ).toMatchObject({ beforeQty: 1, afterQty: 3, productTitle: 'Gélules' })
    expect(
      describeLedgerAjout({
        kind: 'QUANTITY_UPSELL',
        addedValueTnd: 20,
        meta: { method: 'QUANTITY', key: 'v:v2', productId: 'p2', beforeQty: 0, afterQty: 1 },
        lines,
      }),
    ).toMatchObject({ beforeQty: 0, afterQty: 1, productTitle: 'Gel' })
  })
})
