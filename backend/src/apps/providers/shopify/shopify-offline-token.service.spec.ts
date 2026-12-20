import type { AppConnection } from '@prisma/client'

import { ProviderAuthError } from '../../core/provider-auth-error'
import { SHOPIFY_RECONNECT_REQUIRED_MESSAGE } from './shopify-offline-token'
import { ShopifyOfflineTokenService } from './shopify-offline-token.service'

type Creds = Record<string, unknown>

function jsonResponse(status: number, body: unknown): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
    text: async () => text,
  } as unknown as Response
}

function makeService(initial: Creds) {
  let enc = JSON.stringify(initial)
  let row = {
    id: 'conn_1',
    tenantId: 't1',
    provider: 'shopify',
    status: 'CONNECTED',
    lastError: null as string | null,
    authFailureCount: 0,
    credentialsEnc: enc,
    externalAccountId: 'demo.myshopify.com',
  } as unknown as AppConnection

  const prisma = {
    appConnection: {
      findUnique: jest.fn(async () => ({ ...row, credentialsEnc: enc })),
      findMany: jest.fn(async () => [{ ...row, credentialsEnc: enc }]),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        if (typeof data.credentialsEnc === 'string') enc = data.credentialsEnc
        row = { ...row, ...data, credentialsEnc: enc } as AppConnection
        return { ...row }
      }),
    },
  }

  const crypto = {
    decryptJson: (value: string) => JSON.parse(value) as Creds,
    encryptJson: (value: unknown) => JSON.stringify(value),
  }

  const service = new ShopifyOfflineTokenService(prisma as never, crypto as never)
  return {
    service,
    prisma,
    getRow: () => ({ ...row, credentialsEnc: enc, creds: JSON.parse(enc) as Creds }),
    connection: () => ({ ...row, credentialsEnc: enc }) as AppConnection,
  }
}

const freshCreds: Creds = {
  shop: 'demo.myshopify.com',
  clientId: 'cid',
  clientSecret: 'csecret',
  accessToken: 'shpat_old',
  refreshToken: 'shprt_old',
  accessTokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
  refreshTokenExpiresAt: new Date(Date.now() + 80 * 24 * 3600_000).toISOString(),
}

describe('ShopifyOfflineTokenService', () => {
  const prevFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = prevFetch
  })

  it('refreshes before expiry and stores the rotated tokens', async () => {
    const ctx = makeService(freshCreds)
    const fetchMock = jest.fn(async () =>
      jsonResponse(200, {
        access_token: 'shpat_new',
        refresh_token: 'shprt_new',
        expires_in: 3600,
        refresh_token_expires_in: 7776000,
      }),
    )
    ctx.service.fetchImpl = fetchMock as unknown as typeof fetch

    const next = await ctx.service.ensureFreshConnection(ctx.connection())
    const stored = JSON.parse(next.credentialsEnc) as Creds
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(String(init.body)).toContain('grant_type=refresh_token')
    expect(String(init.body)).toContain('refresh_token=shprt_old')
    expect(stored.accessToken).toBe('shpat_new')
    expect(stored.refreshToken).toBe('shprt_new')
    expect(typeof stored.accessTokenExpiresAt).toBe('string')
    expect(typeof stored.refreshTokenExpiresAt).toBe('string')
  })

  it('does not refresh a legacy non-expiring token', async () => {
    const ctx = makeService({
      shop: 'vea.myshopify.com',
      clientId: 'cid',
      clientSecret: 'csecret',
      accessToken: 'shpat_legacy',
    })
    const fetchMock = jest.fn()
    ctx.service.fetchImpl = fetchMock as unknown as typeof fetch
    const next = await ctx.service.ensureFreshConnection(ctx.connection())
    expect(fetchMock).not.toHaveBeenCalled()
    expect(JSON.parse(next.credentialsEnc).accessToken).toBe('shpat_legacy')
  })

  it('on 401 refreshes once and retries the Admin API call once', async () => {
    const ctx = makeService({
      ...freshCreds,
      accessTokenExpiresAt: new Date(Date.now() + 50 * 60_000).toISOString(),
    })
    let graphqlCalls = 0
    const fetchMock = jest.fn(async (url: string) => {
      if (String(url).includes('/admin/oauth/access_token')) {
        return jsonResponse(200, {
          access_token: 'shpat_new',
          refresh_token: 'shprt_new',
          expires_in: 3600,
          refresh_token_expires_in: 7776000,
        })
      }
      graphqlCalls += 1
      if (graphqlCalls === 1) {
        return jsonResponse(401, { errors: 'Invalid API key or access token' })
      }
      return jsonResponse(200, { data: { shop: { name: 'Demo' } } })
    })
    globalThis.fetch = fetchMock as unknown as typeof fetch
    ctx.service.fetchImpl = fetchMock as unknown as typeof fetch

    const res = await ctx.service.runGraphql(ctx.connection(), {
      apiVersion: '2026-10',
      operation: 'shopName',
      query: '{ shop { name } }',
    })
    expect(res.data).toEqual({ shop: { name: 'Demo' } })
    expect(graphqlCalls).toBe(2)
    expect(ctx.getRow().creds.accessToken).toBe('shpat_new')
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/admin/oauth/access_token'))).toHaveLength(1)
  })

  it('serializes concurrent refreshes so Shopify is called once', async () => {
    const ctx = makeService(freshCreds)
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const fetchMock = jest.fn(async () => {
      await gate
      return jsonResponse(200, {
        access_token: 'shpat_new',
        refresh_token: 'shprt_new',
        expires_in: 3600,
        refresh_token_expires_in: 7776000,
      })
    })
    ctx.service.fetchImpl = fetchMock as unknown as typeof fetch

    const first = ctx.service.ensureFreshConnection(ctx.connection())
    const second = ctx.service.ensureFreshConnection(ctx.connection())
    await Promise.resolve()
    release()
    const [a, b] = await Promise.all([first, second])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(a.credentialsEnc).accessToken).toBe('shpat_new')
    expect(JSON.parse(b.credentialsEnc).accessToken).toBe('shpat_new')
  })

  it('marks reconnect required when the refresh token is expired and does not call Shopify', async () => {
    const ctx = makeService({
      ...freshCreds,
      refreshTokenExpiresAt: new Date(Date.now() - 1000).toISOString(),
    })
    const fetchMock = jest.fn()
    ctx.service.fetchImpl = fetchMock as unknown as typeof fetch

    await expect(ctx.service.ensureFreshConnection(ctx.connection())).rejects.toBeInstanceOf(ProviderAuthError)
    await expect(ctx.service.ensureFreshConnection(ctx.connection())).rejects.toThrow(/Reconnexion requise/)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(ctx.getRow().status).toBe('ERROR')
    expect(ctx.getRow().lastError).toBe(SHOPIFY_RECONNECT_REQUIRED_MESSAGE)
    expect(ctx.getRow().creds.refreshRejected).toBe(true)
    expect(ctx.prisma.appConnection.update).toHaveBeenCalledTimes(1)
  })

  it('marks reconnect required when Shopify rejects the refresh token', async () => {
    const ctx = makeService(freshCreds)
    const fetchMock = jest.fn(async () => jsonResponse(401, { error: 'invalid_request' }))
    ctx.service.fetchImpl = fetchMock as unknown as typeof fetch

    await expect(ctx.service.ensureFreshConnection(ctx.connection())).rejects.toThrow(/Reconnexion requise/)
    await expect(ctx.service.ensureFreshConnection(ctx.connection())).rejects.toThrow(/Reconnexion requise/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(ctx.getRow().status).toBe('ERROR')
    expect(ctx.getRow().lastError).toBe(SHOPIFY_RECONNECT_REQUIRED_MESSAGE)
  })
})
