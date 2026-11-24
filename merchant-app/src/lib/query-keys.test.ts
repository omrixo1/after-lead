import { describe, expect, it } from 'vitest'

import { getAppVersion } from '@/lib/app-version'
import { isPersistableQueryKey, queryKeys } from '@/lib/query-keys'

describe('queryKeys', () => {
  const scope = { userId: 'u1', tenantId: 't1' }

  it('scopes orders keys with tenant, user, and app version', () => {
    const key = queryKeys.orders.list(scope, { page: 1 })
    expect(key[0]).toBe('orders')
    expect(key).toContain('t1')
    expect(key).toContain('u1')
    expect(key).toContain(getAppVersion())
    // Order lists are persisted (SWR) but only for this exact tenant + user: see query-persist.test.ts.
    expect(isPersistableQueryKey(key)).toBe(true)
  })

  it('marks config keys as persistable', () => {
    const key = queryKeys.config.stages(scope)
    expect(key[0]).toBe('config')
    expect(isPersistableQueryKey(key)).toBe(true)
  })

  it('keeps integration connection-states out of disk persist', () => {
    const key = queryKeys.integrations.connectionStates(scope)
    expect(key[0]).toBe('integrations')
    expect(isPersistableQueryKey(key)).toBe(false)
  })
})
