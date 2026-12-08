// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { CSRF_COOKIE_NAME, hasWebRefreshCookies, readCsrfCookie } from '@/lib/csrf-cookie'

describe('auth cookies (client-readable)', () => {
  it('can read erp_csrf but never treats erp_rt as a document.cookie value', () => {
    document.cookie = `${CSRF_COOKIE_NAME}=csrf-test-token; path=/`
    // Simulate what a non-HttpOnly refresh cookie would look like if misconfigured.
    document.cookie = 'erp_rt=should-not-be-readable-in-prod; path=/'

    expect(readCsrfCookie()).toBe('csrf-test-token')
    expect(hasWebRefreshCookies()).toBe(true)

    // Application code must never parse erp_rt from document.cookie.
    const names = document.cookie.split(';').map((p) => p.trim().split('=')[0])
    // happy-dom may still expose erp_rt when set via document.cookie in tests;
    // assert our helpers ignore it and only surface CSRF.
    expect(names.includes(CSRF_COOKIE_NAME)).toBe(true)
    expect(readCsrfCookie()).not.toContain('should-not-be-readable')
  })
})
