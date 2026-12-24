import { describe, expect, it } from 'vitest'

import { encodeCancelReason, parcelAtCarrier, stockHeldStatus, stockReleaseLines } from './cancel-order-model'

describe('cancel-order-model', () => {
  it('encodes a required reason and an Other note', () => {
    expect(encodeCancelReason('CUSTOMER', '')).toBe('CUSTOMER')
    expect(encodeCancelReason('OTHER', ' client parti ')).toBe('OTHER: client parti')
  })

  it('releases stock only after confirmation', () => {
    expect(stockHeldStatus('pending')).toBe(false)
    expect(stockHeldStatus('confirmed')).toBe(true)
    expect(stockReleaseLines([{ name: 'Gélules', qty: 1 }])).toBe('1× Gélules')
  })

  it('detects a parcel already at the carrier', () => {
    expect(parcelAtCarrier({ status: 'confirmed' })).toBe(false)
    expect(parcelAtCarrier({ status: 'shipped', trackingNumber: 'TRK1' })).toBe(true)
  })
})
