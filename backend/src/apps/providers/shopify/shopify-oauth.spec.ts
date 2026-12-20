import { BadRequestException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createHmac } from 'crypto'

import { buildOAuthState } from '../../core/oauth-state'
import { OAUTH_STATE_SECRET, ShopifyAdapter, verifyShopifyOAuthQuery } from './shopify.adapter'

const SECRET = 'oauth-unit-secret'

function makeAdapter(deps: {
  getById: jest.Mock
  decryptJson: jest.Mock
  markConnected?: jest.Mock
  noteLastError?: jest.Mock
  setBootResyncError?: jest.Mock
  recordAuthFailure?: jest.Mock
  markError?: jest.Mock
  getByIdAfter?: jest.Mock
  /** Workspaces merged into another one: merged id → target id. */
  mergedInto?: Record<string, string>
}) {
  const connections = {
    getById: deps.getById,
    isSameOrMergedTenant: async (connectionTenantId: string, otherTenantId: string) =>
      connectionTenantId === otherTenantId || deps.mergedInto?.[otherTenantId] === connectionTenantId,
    markConnected: deps.markConnected ?? jest.fn(),
    noteLastError: deps.noteLastError ?? jest.fn().mockResolvedValue(undefined),
    setBootResyncError: deps.setBootResyncError ?? jest.fn().mockResolvedValue(undefined),
    recordAuthFailure: deps.recordAuthFailure ?? jest.fn().mockResolvedValue(undefined),
    markError: deps.markError ?? jest.fn().mockResolvedValue(undefined),
    setLastRegisteredCallbackUrl: jest.fn().mockResolvedValue(undefined),
    decryptCredentials: jest.fn(),
    createPending: jest.fn(),
    findByProviderAccount: jest.fn(),
  }
  const crypto = {
    decryptJson: deps.decryptJson,
    encryptJson: jest.fn(),
  }
  const config = {
    get: (key: string) => {
      if (key === OAUTH_STATE_SECRET) return SECRET
      if (key === 'PUBLIC_API_URL') return 'https://api.afterlead.io'
      if (key === 'SHOPIFY_API_VERSION') return '2026-10'
      return undefined
    },
  } as unknown as ConfigService
  return new ShopifyAdapter(connections as never, crypto as never, config)
}

function signQuery(query: Record<string, string>, secret: string) {
  const entries = Object.entries(query)
    .filter(([k]) => k !== 'hmac' && k !== 'signature')
    .sort(([a], [b]) => a.localeCompare(b))
  const message = entries.map(([k, v]) => `${k}=${v}`).join('&')
  return createHmac('sha256', secret).update(message).digest('hex')
}

describe('Shopify OAuth callback', () => {
  const shop = 'demo.myshopify.com'
  const connection = {
    id: 'conn_1',
    tenantId: 'tenant_1',
    provider: 'shopify',
    externalAccountId: shop,
    credentialsEnc: 'enc',
    settings: { frontendPath: '/platform/apps/shopify' },
  }
  const creds = {
    clientId: 'cid',
    clientSecret: 'csecret',
    shop,
    oauthState: 'nonce-1',
  }

  it('rejette un state altéré', async () => {
    const adapter = makeAdapter({
      getById: jest.fn(),
      decryptJson: jest.fn(),
    })
    await expect(
      adapter.handleOAuthCallback({
        shop,
        code: 'code',
        state: 'not-a-valid-state',
        hmac: 'x',
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('rejette un state expiré', async () => {
    const adapter = makeAdapter({
      getById: jest.fn(),
      decryptJson: jest.fn(),
    })
    const state = buildOAuthState({
      tenantId: 'tenant_1',
      connectionId: 'conn_1',
      nonce: 'nonce-1',
      secret: SECRET,
      now: Date.now() - 20 * 60 * 1000,
    })
    await expect(
      adapter.handleOAuthCallback({ shop, code: 'code', state, hmac: 'x' }),
    ).rejects.toThrow(/expiré/)
  })

  it('rejette un HMAC Shopify incorrect', async () => {
    const adapter = makeAdapter({
      getById: jest.fn().mockResolvedValue(connection),
      decryptJson: jest.fn().mockReturnValue(creds),
    })
    const state = buildOAuthState({
      tenantId: 'tenant_1',
      connectionId: 'conn_1',
      nonce: 'nonce-1',
      secret: SECRET,
    })
    await expect(
      adapter.handleOAuthCallback({
        shop,
        code: 'code',
        state,
        hmac: '0000000000000000000000000000000000000000000000000000000000000000',
      }),
    ).rejects.toThrow(/HMAC/)
  })

  it("rejects a state signed in another workspace", async () => {
    const adapter = makeAdapter({
      getById: jest.fn().mockResolvedValue(connection),
      decryptJson: jest.fn().mockReturnValue(creds),
    })
    const state = buildOAuthState({ tenantId: 'tenant_other', connectionId: 'conn_1', nonce: 'nonce-1', secret: SECRET })
    await expect(adapter.handleOAuthCallback({ shop, code: 'code', state, hmac: 'x' })).rejects.toThrow(
      BadRequestException,
    )
    await expect(adapter.handleOAuthCallback({ shop, code: 'code', state, hmac: 'x' })).rejects.not.toThrow(/HMAC/)
  })

  it('accepts a state signed in a workspace merged into the connection workspace (goes on to the HMAC check)', async () => {
    const adapter = makeAdapter({
      getById: jest.fn().mockResolvedValue(connection),
      decryptJson: jest.fn().mockReturnValue(creds),
      mergedInto: { tenant_old: 'tenant_1' },
    })
    const state = buildOAuthState({ tenantId: 'tenant_old', connectionId: 'conn_1', nonce: 'nonce-1', secret: SECRET })
    await expect(
      adapter.handleOAuthCallback({ shop, code: 'code', state, hmac: '0'.repeat(64) }),
    ).rejects.toThrow(/HMAC/)
  })

  it('keeps CONNECTED after token exchange when listWebhookSubscriptions returns 403', async () => {
    const markConnected = jest.fn().mockImplementation(async (_id: string, patch?: { settings?: Record<string, unknown> }) => ({
      ...connection,
      status: 'CONNECTED',
      credentialsEnc: 'enc-connected',
      settings: { ...connection.settings, ...(patch?.settings ?? {}) },
    }))
    const noteLastError = jest.fn().mockResolvedValue(undefined)
    const setBootResyncError = jest.fn().mockResolvedValue(undefined)
    const recordAuthFailure = jest.fn().mockResolvedValue(undefined)
    const markError = jest.fn().mockResolvedValue(undefined)
    const adapter = makeAdapter({
      getById: jest.fn().mockResolvedValue(connection),
      decryptJson: jest.fn().mockReturnValue({ ...creds, accessToken: 'shpat_live' }),
      markConnected,
      noteLastError,
      setBootResyncError,
      recordAuthFailure,
      markError,
    })
    const state = buildOAuthState({
      tenantId: 'tenant_1',
      connectionId: 'conn_1',
      nonce: 'nonce-1',
      secret: SECRET,
    })
    const query: Record<string, string> = { shop, code: 'code', state, timestamp: '1' }
    query.hmac = signQuery(query, creds.clientSecret)

    const fetchMock = jest.fn(async (url: string) => {
      if (String(url).includes('/admin/oauth/access_token')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({ access_token: 'shpat_live', scope: 'read_orders' }),
        }
      }
      return {
        ok: false,
        status: 403,
        headers: new Headers({ 'x-request-id': 'rid-oauth-403' }),
        text: async () =>
          JSON.stringify({
            errors: 'This app is not approved to access protected customer data',
          }),
        json: async () => ({
          errors: 'This app is not approved to access protected customer data',
        }),
      }
    })
    const prev = globalThis.fetch
    globalThis.fetch = fetchMock as unknown as typeof fetch
    try {
      const result = await adapter.handleOAuthCallback(query)
      expect(result.connection.status).toBe('CONNECTED')
      expect(result.webhookWarning).toBe(
        'Dev Dashboard → app → Settings → Access requests → Protected customer data → Manage → niveau 1 + niveau 2 (Name, Email, Phone, Address) → Request access',
      )
      expect(result.webhookWarning).not.toMatch(/Shopify 403/)
      expect(result.webhookWarning).not.toMatch(/not approved to access protected customer data/)
      expect(result.webhookWarning).not.toMatch(/shpat_live/)
      expect(noteLastError).toHaveBeenCalledWith(
        expect.anything(),
        'Dev Dashboard → app → Settings → Access requests → Protected customer data → Manage → niveau 1 + niveau 2 (Name, Email, Phone, Address) → Request access',
      )
      expect(markConnected).toHaveBeenCalled()
      expect(markError).not.toHaveBeenCalled()
      expect(recordAuthFailure).not.toHaveBeenCalled()
      expect(noteLastError).toHaveBeenCalled()
      expect(setBootResyncError).toHaveBeenCalled()
    } finally {
      globalThis.fetch = prev
    }
  })

  it('exchanges the OAuth code with expiring=1 and stores refresh fields', async () => {
    const markConnected = jest.fn().mockImplementation(async (_id: string, patch?: { credentials?: Record<string, unknown> }) => ({
      ...connection,
      status: 'CONNECTED',
      credentialsEnc: 'enc-connected',
      settings: connection.settings,
      stored: patch?.credentials,
    }))
    const adapter = makeAdapter({
      getById: jest.fn().mockResolvedValue(connection),
      decryptJson: jest.fn().mockReturnValue({ ...creds, accessToken: 'shpat_live' }),
      markConnected,
    })
    const state = buildOAuthState({
      tenantId: 'tenant_1',
      connectionId: 'conn_1',
      nonce: 'nonce-1',
      secret: SECRET,
    })
    const query: Record<string, string> = { shop, code: 'code', state, timestamp: '1' }
    query.hmac = signQuery(query, creds.clientSecret)
    const before = Date.now()
    const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/admin/oauth/access_token')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({
            access_token: 'shpat_live',
            refresh_token: 'shprt_live',
            expires_in: 3600,
            refresh_token_expires_in: 7776000,
            scope: 'read_orders',
          }),
        }
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ data: { webhookSubscriptions: { edges: [] }, currentAppInstallation: { accessScopes: [] } } }),
        text: async () => '',
      }
    })
    const prev = globalThis.fetch
    globalThis.fetch = fetchMock as unknown as typeof fetch
    try {
      await adapter.handleOAuthCallback(query)
      const tokenCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/admin/oauth/access_token'))
      expect(tokenCall).toBeTruthy()
      const body = String((tokenCall?.[1] as RequestInit | undefined)?.body ?? '')
      expect(body).toContain('expiring=1')
      expect(body).toContain('code=code')
      expect(body).not.toContain('shpat_')
      const stored = markConnected.mock.calls[0][1].credentials as Record<string, unknown>
      expect(stored.accessToken).toBe('shpat_live')
      expect(stored.refreshToken).toBe('shprt_live')
      expect(Date.parse(String(stored.accessTokenExpiresAt))).toBeGreaterThanOrEqual(before + 3500_000)
      expect(Date.parse(String(stored.refreshTokenExpiresAt))).toBeGreaterThanOrEqual(before + 7770000_000)
      expect(JSON.stringify(stored)).not.toMatch(/shpat_live.*logger/)
    } finally {
      globalThis.fetch = prev
    }
  })

  it('verifyShopifyOAuthQuery accepte un HMAC valide', () => {
    const query: Record<string, string> = {
      shop,
      code: 'abc',
      state: 's',
      timestamp: '123',
    }
    query.hmac = signQuery(query, 'secret')
    expect(verifyShopifyOAuthQuery(query, 'secret')).toBe(true)
    expect(verifyShopifyOAuthQuery({ ...query, hmac: 'bad' }, 'secret')).toBe(false)
  })
})
