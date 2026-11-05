// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { isPersistableQueryKey, queryKeys } from '@/lib/query-keys'

describe('query persist filter (phase 3)', () => {
  const scope = { userId: 'u1', tenantId: 't1' }

  it('allows config roots only', () => {
    expect(isPersistableQueryKey(queryKeys.config.stages(scope))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.config.settings(scope, 'shipping'))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.config.aiStatus(scope))).toBe(true)
  })

  it('blocks PII list domains from disk', () => {
    expect(isPersistableQueryKey(queryKeys.orders.list(scope, { page: 1 }))).toBe(false)
    expect(isPersistableQueryKey(queryKeys.confirmation.session(scope))).toBe(false)
    expect(isPersistableQueryKey(queryKeys.dashboard.overview(scope, {}))).toBe(false)
    expect(isPersistableQueryKey(queryKeys.stock.list(scope, {}))).toBe(false)
  })
})
