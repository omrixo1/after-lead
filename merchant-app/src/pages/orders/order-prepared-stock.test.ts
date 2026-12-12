import { describe, expect, it } from 'vitest'

import type { StockLinePreview } from '@/lib/inventory-api'

import { preparedStockForLine, summarizePreparedStock } from './order-prepared-stock'

const line = (over: Partial<StockLinePreview>): StockLinePreview => ({
  index: 0,
  variantId: 'v1',
  mappingStatus: 'MAPPED',
  tone: 'red',
  available: 0,
  shelfAvailable: 3,
  need: 1,
  reorderPoint: null,
  label: 'Colis',
  ...over,
})

describe('preparedStockForLine', () => {
  it('parcel mode: ready from available, units from shelf', () => {
    expect(preparedStockForLine(line({ available: 1, tone: 'green' }), true)).toEqual({
      parcelReady: 1,
      parcelNeed: 1,
      unitsInStock: 3,
    })
    expect(preparedStockForLine(line({ available: 0, tone: 'red' }), true)).toEqual({
      parcelReady: 0,
      parcelNeed: 1,
      unitsInStock: 3,
    })
  })

  it('shelf mode: units from available only', () => {
    expect(preparedStockForLine(line({ available: 5 }), false)).toEqual({
      parcelReady: 0,
      parcelNeed: 0,
      unitsInStock: 5,
    })
  })
})

describe('summarizePreparedStock', () => {
  it('aggregates mapped lines and prefers parcel wait qty', () => {
    const summary = summarizePreparedStock(
      [
        line({ index: 0, available: 0, shelfAvailable: 2 }),
        line({ index: 1, available: 1, tone: 'green', shelfAvailable: 1 }),
      ],
      { parcelOnly: true, parcelWaitQty: 2 },
    )
    expect(summary).toEqual({ parcelReady: 1, parcelNeed: 2, unitsInStock: 3 })
  })
})