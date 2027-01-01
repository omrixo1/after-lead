import { describe, expect, it } from 'vitest'

import { backgroundRefreshKeepsOpenOrder, isStaleSearchResponse } from './confirmation-open-order'

describe('confirmation open order', () => {
  it('keeps the open order when a refresh returns a different id or none', () => {
    expect(backgroundRefreshKeepsOpenOrder('ord-search', 'ord-next')).toBe(true)
    expect(backgroundRefreshKeepsOpenOrder('ord-search', null)).toBe(true)
    expect(backgroundRefreshKeepsOpenOrder('ord-search', 'ord-search')).toBe(false)
    expect(backgroundRefreshKeepsOpenOrder(null, 'ord-next')).toBe(false)
  })

  it('treats an older search sequence as stale', () => {
    expect(isStaleSearchResponse(1, 2)).toBe(true)
    expect(isStaleSearchResponse(2, 2)).toBe(false)
  })
})
