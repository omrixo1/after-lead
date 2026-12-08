import type { Request, Response } from 'express'

import {
  AUTH_CSRF_COOKIE,
  AUTH_REFRESH_COOKIE,
  assertRefreshCsrf,
  clearAuthCookies,
  readRefreshTokenFromRequest,
  setAuthCookies,
  stripRefreshForWebClient,
  useWebAuthCookies,
} from './auth-cookies'

function mockRes() {
  const cookies: Array<{ name: string; value: string; opts: Record<string, unknown> }> = []
  const cleared: string[] = []
  const res = {
    cookie(name: string, value: string, opts: Record<string, unknown>) {
      cookies.push({ name, value, opts })
    },
    clearCookie(name: string) {
      cleared.push(name)
    },
  } as unknown as Response
  return { res, cookies, cleared }
}

describe('auth-cookies', () => {
  it('useWebAuthCookies when no X-Device-Id', () => {
    expect(useWebAuthCookies({ headers: {} })).toBe(true)
    expect(useWebAuthCookies({ headers: { 'x-device-id': 'phone-1' } })).toBe(false)
  })

  it('setAuthCookies sets erp_rt httpOnly and erp_csrf readable', () => {
    const { res, cookies } = mockRes()
    setAuthCookies(res, 'refresh-secret-token-xyz')
    expect(cookies).toHaveLength(2)
    const rt = cookies.find((c) => c.name === AUTH_REFRESH_COOKIE)
    const csrf = cookies.find((c) => c.name === AUTH_CSRF_COOKIE)
    expect(rt?.opts.httpOnly).toBe(true)
    expect(csrf?.opts.httpOnly).toBe(false)
    expect(rt?.opts.path).toBe('/api')
    expect(csrf?.opts.sameSite).toBe('strict')
  })

  it('stripRefreshForWebClient omits refresh_token and sets cookies', () => {
    const { res, cookies } = mockRes()
    const out = stripRefreshForWebClient(
      { headers: {} },
      res,
      { access_token: 'a', refresh_token: 'r'.repeat(20), expiresIn: 1, user: {} },
    )
    expect(out).not.toHaveProperty('refresh_token')
    expect((out as { access_token: string }).access_token).toBe('a')
    expect(cookies.some((c) => c.name === AUTH_REFRESH_COOKIE)).toBe(true)
  })

  it('readRefreshTokenFromRequest prefers cookie over body', () => {
    const req = {
      cookies: { [AUTH_REFRESH_COOKIE]: 'cookie-token-abcdefghij' },
    } as unknown as Request
    expect(
      readRefreshTokenFromRequest(req, 'body-token-abcdefghijkl')?.refreshToken,
    ).toBe('cookie-token-abcdefghij')
    expect(readRefreshTokenFromRequest(req, 'body-token-abcdefghijkl')?.fromCookie).toBe(true)
  })

  it('readRefreshTokenFromRequest accepts body when no cookie', () => {
    const req = { cookies: {} } as unknown as Request
    expect(readRefreshTokenFromRequest(req, 'body-token-abcdefghijkl')?.fromCookie).toBe(false)
  })

  it('assertRefreshCsrf rejects mismatch', () => {
    const req = {
      cookies: { [AUTH_CSRF_COOKIE]: 'a' },
      headers: { 'x-csrf-token': 'b' },
    } as unknown as Request
    expect(() => assertRefreshCsrf(req)).toThrow()
  })

  it('clearAuthCookies clears both names', () => {
    const { res, cleared } = mockRes()
    clearAuthCookies(res)
    expect(cleared).toContain(AUTH_REFRESH_COOKIE)
    expect(cleared).toContain(AUTH_CSRF_COOKIE)
  })
})