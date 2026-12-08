// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  legacyRefresh: null as string | null,
  csrf: false,
  access: null as string | null,
}))

vi.mock('@/auth/token-storage', () => ({
  getLegacyWebRefreshToken: () => state.legacyRefresh,
  getStoredToken: () => state.access,
  isRememberedSession: () => true,
  setStoredToken: vi.fn((t: string) => {
    state.access = t
  }),
  setStoredAuthUser: vi.fn(),
  clearLegacyWebAuthTokensFromStorage: vi.fn(() => {
    state.legacyRefresh = null
  }),
  clearStoredToken: vi.fn(() => {
    state.access = null
  }),
}))

vi.mock('@/lib/csrf-cookie', () => ({
  hasWebRefreshCookies: () => state.csrf,
}))

vi.mock('@/auth/token-events', () => ({
  notifyAccessTokenChange: vi.fn(),
}))

vi.mock('@/lib/api', async (orig) => {
  const actual = await orig<typeof import('@/lib/api')>()
  return {
    ...actual,
    apiFetch: vi.fn(async () => ({
      access_token: 'new-access',
      expiresIn: 3600,
      user: { id: 'u1', email: 'a@b.c', roles: [], isSuperAdmin: false },
    })),
  }
})

import { apiFetch } from '@/lib/api'
import { tryMigrateLegacyWebRefresh } from '@/lib/legacy-refresh-migrate'

describe('tryMigrateLegacyWebRefresh', () => {
  beforeEach(() => {
    state.legacyRefresh = null
    state.csrf = false
    state.access = null
    vi.mocked(apiFetch).mockClear()
  })

  it('skips when no legacy refresh token', async () => {
    expect(await tryMigrateLegacyWebRefresh()).toBe('skipped')
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('skips when csrf cookie already present', async () => {
    state.legacyRefresh = 'legacy-refresh-token-xyz'
    state.csrf = true
    expect(await tryMigrateLegacyWebRefresh()).toBe('skipped')
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('POSTs legacy refresh once and clears storage keys', async () => {
    state.legacyRefresh = 'legacy-refresh-token-xyz'
    state.access = 'old-access'
    const next = await tryMigrateLegacyWebRefresh()
    expect(next).toBe('new-access')
    expect(apiFetch).toHaveBeenCalledWith(
      '/auth/refresh',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
      }),
    )
    const body = JSON.parse(String(vi.mocked(apiFetch).mock.calls[0]![1]?.body))
    expect(body.refreshToken).toBe('legacy-refresh-token-xyz')
    expect(state.legacyRefresh).toBeNull()
    expect(state.access).toBe('new-access')
  })
})
