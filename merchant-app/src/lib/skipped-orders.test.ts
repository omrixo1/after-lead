import { describe, expect, it } from 'vitest'

import { ApiError } from '@/lib/api'
import {
  isStatusChangedError,
  pickExpected,
  skippedFromError,
  skippedFromHeader,
  type SkippedOrder,
} from '@/lib/skipped-orders'

const skipped: SkippedOrder = {
  orderId: 'o1',
  externalNumber: '1026',
  reason: 'STATUS_CHANGED',
  expectedStatus: 'PENDING',
  currentStatus: 'CONFIRMED',
}

describe('skipped orders', () => {
  it('reads the skipped list from a 409 STATUS_CHANGED only', () => {
    const conflict = new ApiError(409, 'changed', { skipped: [skipped] }, { code: 'STATUS_CHANGED' })
    expect(isStatusChangedError(conflict)).toBe(true)
    expect(skippedFromError(conflict)).toEqual([skipped])
    expect(skippedFromError(new ApiError(409, 'other', { skipped: [skipped] }, { code: 'STAGE_HAS_ORDERS' }))).toEqual([])
    expect(skippedFromError(new Error('boom'))).toEqual([])
  })

  it('reads the PDF response header', () => {
    const value = encodeURIComponent(JSON.stringify({ total: 1, items: [skipped] }))
    const res = new Response('pdf', { headers: { 'X-Skipped-Orders': value } })
    expect(skippedFromHeader(res)).toEqual([skipped])
    expect(skippedFromHeader(new Response('pdf'))).toEqual([])
    expect(skippedFromHeader(new Response('pdf', { headers: { 'X-Skipped-Orders': '%%' } }))).toEqual([])
  })

  it('picks the expected statuses of a chunk', () => {
    const expected = { a: 'CONFIRMED', b: 'PENDING' } as const
    expect(pickExpected(expected, ['b', 'c'])).toEqual({ b: 'PENDING' })
    expect(pickExpected(expected, ['c'])).toBeUndefined()
    expect(pickExpected(undefined, ['a'])).toBeUndefined()
  })
})
