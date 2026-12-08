// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const logout = vi.hoisted(() => vi.fn())
vi.mock('@/auth/access', () => ({ clearSessionAndRedirectToLogin: logout }))
vi.mock('@/lib/ui-text-bridge', () => ({ uiText: (k: string) => k }))
vi.mock('@/lib/bug-report/rings', () => ({ recordBugApiCall: () => undefined }))

import { ApiError, apiFetch } from '@/lib/api'
import { isApiDown, markApiReachable } from '@/lib/api-reachability'
import { CSRF_COOKIE_NAME } from '@/lib/csrf-cookie'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function setCsrfCookie(value: string) {
  document.cookie = `${CSRF_COOKIE_NAME}=${encodeURIComponent(value)}; path=/`
}

/** Expired access token + refresh cookie: keep session via POST /auth/refresh. */
describe('apiFetch → 401 → refresh', () => {
  beforeEach(() => {
    setCsrfCookie('csrf-test')
    logout.mockReset()
    markApiReachable()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    document.cookie = `${CSRF_COOKIE_NAME}=; Max-Age=0; path=/`
    markApiReachable()
  })

  function stubFetch(refresh: () => Response | Promise<Response>) {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (String(url).includes('/auth/refresh')) return refresh()
      if (String(url).includes('/health')) return json(503, {})
      return json(401, { code: 'UNAUTHORIZED', message: 'expired' })
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('refresh answers 503 (database down) → 503 error, banner on, NO logout', async () => {
    stubFetch(() =>
      json(503, { code: 'SERVICE_UNAVAILABLE', message: 'Serveur momentanément indisponible' }),
    )
    const err = await apiFetch('/orders', { token: 'old' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(503)
    expect(isApiDown()).toBe(true)
    expect(logout).not.toHaveBeenCalled()
  })

  it('refresh cannot reach the server at all (network) → no logout', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')))
    const err = await apiFetch('/orders', { token: 'old' }).catch((e: unknown) => e)
    expect((err as ApiError).status).toBe(503)
    expect(logout).not.toHaveBeenCalled()
  })

  it('refresh token really rejected (401) → session over, logout', async () => {
    stubFetch(() => json(401, { code: 'UNAUTHORIZED', message: 'refresh expired' }))
    const err = await apiFetch('/orders', { token: 'old' }).catch((e: unknown) => e)
    expect((err as ApiError).status).toBe(401)
    expect(logout).toHaveBeenCalledWith('session_expired')
  })

  it('successful refresh stores the new access token in memory and retries with it', async () => {
    let calls = 0
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/auth/refresh')) {
        const hdrs = new Headers(init?.headers)
        expect(hdrs.get('X-CSRF-Token')).toBe('csrf-test')
        return json(200, {
          access_token: 'fresh',
          expiresIn: 3600,
          user: { id: 'u1', email: 'a@b.c', tenantId: 't1' },
        })
      }
      calls += 1
      if (calls === 1) return json(401, { code: 'UNAUTHORIZED', message: 'expired' })
      const hdrs = new Headers(init?.headers)
      expect(hdrs.get('Authorization')).toBe('Bearer fresh')
      return json(200, { ok: true })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { getStoredToken } = await import('@/auth/token-storage')
    const res = await apiFetch<{ ok: boolean }>('/orders', { token: 'old' })
    expect(res).toEqual({ ok: true })
    expect(getStoredToken()).toBe('fresh')
  })
})