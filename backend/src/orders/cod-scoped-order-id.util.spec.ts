import {
  filterCodScopedOrderIds,
  isCodScopedOrderId,
} from './cod-scoped-order-id.util'

describe('isCodScopedOrderId', () => {
  it('accepts positive Shopify ids', () => {
    expect(isCodScopedOrderId('12345')).toBe(true)
    expect(isCodScopedOrderId('  99  ')).toBe(true)
  })

  it('accepts negative manual / storefront synthetic ids', () => {
    expect(isCodScopedOrderId('-42')).toBe(true)
    expect(isCodScopedOrderId('-1')).toBe(true)
  })

  it('rejects malformed ids', () => {
    expect(isCodScopedOrderId('')).toBe(false)
    expect(isCodScopedOrderId('abc')).toBe(false)
    expect(isCodScopedOrderId('12.3')).toBe(false)
    expect(isCodScopedOrderId('12a')).toBe(false)
    expect(isCodScopedOrderId('--1')).toBe(false)
  })
})

describe('filterCodScopedOrderIds', () => {
  it('keeps scoped ids only', () => {
    expect(filterCodScopedOrderIds(['1', '-2', 'x', '003'])).toEqual([
      '1',
      '-2',
      '003',
    ])
  })
})
