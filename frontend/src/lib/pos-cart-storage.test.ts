import { afterEach, describe, expect, it } from 'vitest'

import {
  clearAllPosCarts,
  clearLegacyPosCart,
  clearPosCart,
  loadPosCart,
  savePosCart,
} from '@/lib/pos-cart-storage'

describe('pos-cart-storage', () => {
  afterEach(() => {
    clearAllPosCarts()
    clearLegacyPosCart()
  })

  it('scopes cart by tenant+user in memory (sessionStorage when available)', () => {
    const scope = { tenantId: 't1', userId: 'u1' }
    savePosCart(scope, {
      lines: [],
      customerName: 'Alice',
      customerPhone: '20000000',
      discountKind: null,
      discountValue: null,
    })
    expect(loadPosCart(scope)?.customerPhone).toBe('20000000')
    expect(loadPosCart({ tenantId: 't2', userId: 'u1' })).toBeNull()
    clearPosCart(scope)
    expect(loadPosCart(scope)).toBeNull()
  })

  it('clearAllPosCarts wipes every scoped key', () => {
    savePosCart(
      { tenantId: 't1', userId: 'u1' },
      {
        lines: [],
        customerName: 'A',
        customerPhone: '1',
        discountKind: null,
        discountValue: null,
      },
    )
    clearAllPosCarts()
    expect(loadPosCart({ tenantId: 't1', userId: 'u1' })).toBeNull()
  })
})
