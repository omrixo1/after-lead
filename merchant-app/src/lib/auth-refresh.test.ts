// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const logout = vi.hoisted(() => vi.fn())
vi.mock('@/auth/access', () => ({ clearSessionAndRedirectToLogin: logout }))
vi.mock('@/lib/ui-text-bridge', () => ({ uiText: (k: string) => k }))
vi.mock('@/lib/bug-report/rings', () => ({ recordBugApiCall: () => undefined }))

import { ApiError, apiFetch } from '@/lib/api'
import { isApiDown, markApiReachable } from '@/lib/api-reachability'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/** Expired access token + refresh that cannot reach the server: keep the session, never log out. */
describe('apiFetch → 401 → refresh', () => {
  beforeEach(() => {
    localStorage.setItem('erp_refresh_token', 'r1')
    logout.mockReset()
    markApiReachable()
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    markApiReachable()
  })

  function stubFetch(refresh: () => Response | Promise<Response>) {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/auth/refresh')) return refresh()
      if (String(url).includes('/health')) return json(503, {})
      return json(401, { code: 'UNAUTHORIZED', message: 'expired' })
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('refresh answers 503 (database down) → 503 error, banner on, NO logout', async () => {
    stubFetch(() => json(503, { code: 'SERVICE_UNAVAILABLE', message: 'Serveur momentanément indisponible' }))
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

  it('successful refresh stores the new access token and retries with it', async () => {
    let calls = 0
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/auth/refresh')) {
        return json(200, {
          access_token: 'fresh',
          expiresIn: 3600,
          user: { id: 'u1', email: 'a@b.c', tenantId: 't1' },
        })
      }
      calls += 1
      if (calls === 1) return json(401, { code: 'UNAUTHORIZED', message: 'expired' })
      return json(200, { ok: true })
    })
    vi.stubGlobal('fetch', fetchMock)
    localStorage.setItem('erp_refresh_token', 'r1')
    const res = await apiFetch<{ ok: boolean }>('/orders', { token: 'old' })
    expect(res).toEqual({ ok: true })
    expect(localStorage.getItem('erp_access_token') ?? sessionStorage.getItem('erp_access_token')).toBe(
      'fresh',
    )
  })
})
