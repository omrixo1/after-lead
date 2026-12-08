import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  createMemoryErpCacheBackend,
  resetErpCacheDbForTests,
  setErpCacheBackendForTests,
} from '@/lib/erp-cache-db'
import {
  clearAllPosCarts,
  clearLegacyPosCart,
  clearPosCart,
  hydratePosCart,
  savePosCart,
} from '@/lib/pos-cart-storage'
import { resetOfflineQueuesMigrationForTests, setOfflineQueueScope } from '@/lib/offline-queues'

describe('pos-cart-storage', () => {
  beforeEach(() => {
    setErpCacheBackendForTests(createMemoryErpCacheBackend())
    resetOfflineQueuesMigrationForTests()
  })

  afterEach(() => {
    clearAllPosCarts()
    clearLegacyPosCart()
    setErpCacheBackendForTests(null)
    resetErpCacheDbForTests()
    setOfflineQueueScope(null)
  })

  it('scopes cart by tenant+user in IndexedDB', async () => {
    const scope = { tenantId: 't1', userId: 'u1' }
    setOfflineQueueScope(scope)
    savePosCart(scope, {
      lines: [],
      customerName: 'Alice',
      customerPhone: '20000000',
      discountKind: null,
      discountValue: null,
    })
    expect((await hydratePosCart(scope))?.customerPhone).toBe('20000000')
    expect(await hydratePosCart({ tenantId: 't2', userId: 'u1' })).toBeNull()
    clearPosCart(scope)
    expect(await hydratePosCart(scope)).toBeNull()
  })

  it('clearAllPosCarts wipes every scoped key', async () => {
    const scope = { tenantId: 't1', userId: 'u1' }
    setOfflineQueueScope(scope)
    savePosCart(scope, {
      lines: [],
      customerName: 'A',
      customerPhone: '1',
      discountKind: null,
      discountValue: null,
    })
    clearAllPosCarts()
    expect(await hydratePosCart(scope)).toBeNull()
  })
})
