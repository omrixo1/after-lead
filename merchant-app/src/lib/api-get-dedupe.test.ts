import { afterEach, describe, expect, it, vi } from 'vitest'

import { coalesceIdempotentGet, idempotentGetKey, warnDuplicateGet } from '@/lib/api-get-dedupe'

describe('api-get-dedupe', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('coalesces parallel GET callers into one runner', async () => {
    let runs = 0
    const run = () =>
      new Promise<string>((resolve) => {
        runs += 1
        setTimeout(() => resolve('ok'), 20)
      })
    const key = idempotentGetKey('GET', '/inventory/settings')
    const [a, b] = await Promise.all([coalesceIdempotentGet(key, run), coalesceIdempotentGet(key, run)])
    expect(a).toBe('ok')
    expect(b).toBe('ok')
    expect(runs).toBe(1)
  })

  it('warns in DEV when the same GET starts twice within 500ms', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const key = idempotentGetKey('GET', '/users/me/account')
    warnDuplicateGet(key)
    warnDuplicateGet(key)
    expect(warn).toHaveBeenCalledTimes(1)
  })
})