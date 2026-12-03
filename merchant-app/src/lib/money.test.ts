import { describe, expect, it } from 'vitest'

import {
  DEFAULT_DELIVERY_FEE_TND,
  formatMoney,
  manualCreateOrderDeliveryFee,
  resolveCodTotal,
  resolveDeliveryFee,
} from './money'

describe('formatMoney', () => {
  it('formats with fr-TN thousands separator and 3 decimals', () => {
    expect(formatMoney(629.95)).toBe('629,950 TND')
    expect(formatMoney(7)).toBe('7,000 TND')
    expect(formatMoney(0)).toBe('0,000 TND')
  })
})

describe('resolveDeliveryFee', () => {
  it('prefers order shipping fee when > 0', () => {
    expect(resolveDeliveryFee({ shippingFee: 8.5, settingsDefaultFee: 7 })).toBe(8.5)
  })

  it('falls back to channel then settings then 7.000', () => {
    expect(resolveDeliveryFee({ shippingFee: 0, channelFee: 5 })).toBe(5)
    expect(resolveDeliveryFee({ shippingFee: 0, channelFee: 0, settingsDefaultFee: 7 })).toBe(7)
    expect(resolveDeliveryFee({ shippingFee: 0 })).toBe(DEFAULT_DELIVERY_FEE_TND)
  })
})

describe('manualCreateOrderDeliveryFee', () => {
  it('uses the typed fee when set (including 0)', () => {
    expect(manualCreateOrderDeliveryFee({ typedFee: 0, apiFee: 7 })).toBe(0)
    expect(manualCreateOrderDeliveryFee({ typedFee: 8.5, apiFee: 7 })).toBe(8.5)
  })

  it('falls back to DEFAULT_DELIVERY_FEE_TND while the API fee is loading or 0', () => {
    expect(manualCreateOrderDeliveryFee({ typedFee: null, apiFee: undefined })).toBe(
      DEFAULT_DELIVERY_FEE_TND,
    )
    expect(manualCreateOrderDeliveryFee({ typedFee: null, apiFee: 0 })).toBe(DEFAULT_DELIVERY_FEE_TND)
    expect(manualCreateOrderDeliveryFee({ typedFee: null, apiFee: 9 })).toBe(9)
  })
})

describe('resolveCodTotal', () => {
  it('never injects the default fee: free shipping stays 0 and COD = channel total', () => {
    const { fee, total } = resolveCodTotal({ total: 39.92, shippingFee: 0 })
    expect(fee).toBe(0)
    expect(total).toBe(39.92)
  })

  it('keeps the stored fee and total as-is', () => {
    const { fee, total } = resolveCodTotal({ total: 636.95, shippingFee: 7 })
    expect(fee).toBe(7)
    expect(total).toBe(636.95)
  })
})
