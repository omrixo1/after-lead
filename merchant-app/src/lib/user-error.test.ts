import { describe, expect, it } from 'vitest'

import { ApiError } from '@/lib/api'
import { getAppLocale, translate } from '@/lib/i18n'
import { formatRequestRef, toUserFacingError } from '@/lib/user-error'

describe('toUserFacingError', () => {
  it('strips path leaks from ApiError messages', () => {
    const err = new ApiError(
      500,
      'ENOENT open /Users/mac/Desktop/ERP/secret.json',
      { code: 'INTERNAL_ERROR', requestId: 'deadbeef' },
      { code: 'INTERNAL_ERROR', requestId: 'deadbeef' },
    )
    expect(err.requestId).toBe('deadbeef')
    const u = toUserFacingError(err)
    expect(u.message).not.toMatch(/\/Users\//)
    expect(u.requestId).toBe('deadbeef')
    expect(u.retryable).toBe(true)
  })

  it('formats short request refs', () => {
    expect(formatRequestRef('abcdef0123456789')).toBe('abcdef012345')
    expect(formatRequestRef(null)).toBeNull()
  })

  it('uses the translated safe fallback for internal error details', () => {
    const u = toUserFacingError(new Error('ENOENT /Users/x/node_modules'))
    expect(u.message).toBe(translate(getAppLocale(), 'errors.generic'))
  })
})
