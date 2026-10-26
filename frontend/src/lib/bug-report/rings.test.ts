import { describe, expect, it } from 'vitest'

import { getBugApiCalls, recordBugApiCall, ensureBugConsoleRing } from './rings'

describe('bug-report rings', () => {
  it('keeps only the last 20 API calls without query strings', () => {
    for (let i = 0; i < 25; i++) {
      recordBugApiCall({
        method: 'get',
        path: `/orders/${i}?token=secret`,
        status: 200,
        durationMs: i,
        requestId: `r${i}`,
      })
    }
    const calls = getBugApiCalls()
    expect(calls).toHaveLength(20)
    expect(calls[0].path).toBe('/orders/5')
    expect(calls[19].path).toBe('/orders/24')
    expect(calls.every((c) => !c.path.includes('?'))).toBe(true)
  })

  it('patches console without throwing', () => {
    expect(() => ensureBugConsoleRing()).not.toThrow()
    expect(() => ensureBugConsoleRing()).not.toThrow()
  })
})
