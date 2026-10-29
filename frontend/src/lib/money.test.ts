import { describe, expect, it } from 'vitest'

import {
  DEFAULT_DELIVERY_FEE_TND,
  formatMoney,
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

describe('resolveCodTotal', () => {
  it('replaces a zero stored fee with the resolved fee in COD total', () => {
    const { fee, total } = resolveCodTotal({
      total: 629.95,
      shippingFee: 0,
      settingsDefaultFee: 7,
    })
    expect(fee).toBe(7)
    expect(total).toBe(636.95)
  })

  it('keeps total when shipping fee already applied', () => {
    const { fee, total } = resolveCodTotal({
      total: 636.95,
      shippingFee: 7,
    })
    expect(fee).toBe(7)
    expect(total).toBe(636.95)
  })
})
