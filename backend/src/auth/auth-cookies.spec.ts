import type { Request, Response } from 'express'

import {
  AUTH_CSRF_COOKIE,
  AUTH_PERSIST_COOKIE,
  AUTH_REFRESH_COOKIE,
  assertRefreshCsrf,
  clearAuthCookies,
  readRefreshTokenFromRequest,
  reissueReadableAuthCookies,
  setAuthCookies,
  stripRefreshForWebClient,
  useWebAuthCookies,
} from './auth-cookies'

function mockRes() {
  const cookies: Array<{ name: string; value: string; opts: Record<string, unknown> }> = []
  const cleared: Array<{ name: string; opts: Record<string, unknown> }> = []
  const res = {
    cookie(name: string, value: string, opts: Record<string, unknown>) {
      cookies.push({ name, value, opts })
    },
    clearCookie(name: string, opts: Record<string, unknown> = {}) {
      cleared.push({ name, opts })
    },
  } as unknown as Response
  return { res, cookies, cleared }
}

describe('auth-cookies', () => {
  it('useWebAuthCookies when no X-Device-Id', () => {
    expect(useWebAuthCookies({ headers: {} })).toBe(true)
    expect(useWebAuthCookies({ headers: { 'x-device-id': 'phone-1' } })).toBe(false)
  })

  it('setAuthCookies: erp_rt Path=/api httpOnly; erp_csrf Path=/ readable', () => {
    const { res, cookies, cleared } = mockRes()
    setAuthCookies(res, 'refresh-secret-token-xyz')
    const rt = cookies.find((c) => c.name === AUTH_REFRESH_COOKIE)
    const csrf = cookies.find((c) => c.name === AUTH_CSRF_COOKIE)
    const persist = cookies.find((c) => c.name === AUTH_PERSIST_COOKIE)
    expect(rt?.opts.httpOnly).toBe(true)
    expect(rt?.opts.path).toBe('/api')
    expect(csrf?.opts.httpOnly).toBe(false)
    expect(csrf?.opts.path).toBe('/')
    expect(csrf?.opts.sameSite).toBe('strict')
    expect(persist?.value).toBe('1')
    expect(persist?.opts.path).toBe('/')
    expect(cleared.some((c) => c.name === AUTH_CSRF_COOKIE && c.opts.path === '/api')).toBe(true)
  })

  it('setAuthCookies rememberMe=false omits maxAge (session cookies)', () => {
    const { res, cookies } = mockRes()
    setAuthCookies(res, 'refresh-secret-token-xyz', { rememberMe: false })
    for (const c of cookies) {
      expect(c.opts.maxAge).toBeUndefined()
    }
    expect(cookies.find((c) => c.name === AUTH_PERSIST_COOKIE)?.value).toBe('0')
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

  it('assertRefreshCsrf accepts cookie-only (legacy Path=/api migration)', () => {
    const req = {
      cookies: { [AUTH_CSRF_COOKIE]: 'csrf-only' },
      headers: {},
    } as unknown as Request
    expect(() => assertRefreshCsrf(req)).not.toThrow()
  })

  it('assertRefreshCsrf rejects mismatch when header present', () => {
    const req = {
      cookies: { [AUTH_CSRF_COOKIE]: 'a' },
      headers: { 'x-csrf-token': 'b' },
    } as unknown as Request
    expect(() => assertRefreshCsrf(req)).toThrow()
  })

  it('clearAuthCookies clears refresh on /api and csrf on both paths', () => {
    const { res, cleared } = mockRes()
    clearAuthCookies(res)
    expect(cleared.some((c) => c.name === AUTH_REFRESH_COOKIE && c.opts.path === '/api')).toBe(true)
    expect(cleared.some((c) => c.name === AUTH_CSRF_COOKIE && c.opts.path === '/')).toBe(true)
    expect(cleared.some((c) => c.name === AUTH_CSRF_COOKIE && c.opts.path === '/api')).toBe(true)
    expect(cleared.some((c) => c.name === AUTH_PERSIST_COOKIE)).toBe(true)
  })

  it('reissueReadableAuthCookies respects erp_persist=0', () => {
    const { res, cookies } = mockRes()
    reissueReadableAuthCookies(res, 'refresh-secret-token-xyz', {
      cookies: { [AUTH_PERSIST_COOKIE]: '0' },
    })
    expect(cookies.find((c) => c.name === AUTH_PERSIST_COOKIE)?.value).toBe('0')
    expect(cookies.find((c) => c.name === AUTH_REFRESH_COOKIE)?.opts.maxAge).toBeUndefined()
  })
})
