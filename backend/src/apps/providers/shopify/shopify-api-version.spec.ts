import { ConfigService } from '@nestjs/config'

import { DEFAULT_SHOPIFY_API_VERSION, OAUTH_STATE_SECRET, ShopifyAdapter } from './shopify.adapter'

function makeAdapter(env: Record<string, string | undefined>) {
  const config = {
    get: (key: string) => env[key],
  } as unknown as ConfigService
  return new ShopifyAdapter({} as never, {} as never, config)
}

describe('Shopify API version', () => {
  it('utilise SHOPIFY_API_VERSION pour construire les URLs Admin API', () => {
    const adapter = makeAdapter({
      [OAUTH_STATE_SECRET]: 'test-key',
      SHOPIFY_API_VERSION: '2026-10',
      PUBLIC_API_URL: 'https://api.example.com',
    })
    expect(adapter.apiVersion()).toBe('2026-10')
    expect(adapter.adminApiUrl('demo.myshopify.com', 'graphql.json')).toBe(
      'https://demo.myshopify.com/admin/api/2026-10/graphql.json',
    )
    expect(adapter.adminApiUrl('demo.myshopify.com', '/orders.json')).toBe(
      'https://demo.myshopify.com/admin/api/2026-10/orders.json',
    )
  })

  it('défaut 2026-10 si env absente', () => {
    const adapter = makeAdapter({
      [OAUTH_STATE_SECRET]: 'test-key',
    })
    expect(adapter.apiVersion()).toBe(DEFAULT_SHOPIFY_API_VERSION)
    expect(adapter.adminApiUrl('x.myshopify.com', 'graphql.json')).toContain('/admin/api/2026-10/')
  })

  it('fetchOrdersSince appelle GraphQL avec la version env', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({
        data: { orders: { pageInfo: { hasNextPage: false, endCursor: null }, edges: [] } },
      }),
    })
    const prev = globalThis.fetch
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const crypto = {
      decryptJson: jest.fn().mockReturnValue({
        accessToken: 'tok',
        shop: 'demo.myshopify.com',
      }),
    }
    const adapter = new ShopifyAdapter(
      { noteLastError: jest.fn(), recordAuthFailure: jest.fn() } as never,
      crypto as never,
      {
        get: (key: string) =>
          key === 'SHOPIFY_API_VERSION'
            ? '2026-04'
            : key === OAUTH_STATE_SECRET
              ? 'k'
              : undefined,
      } as unknown as ConfigService,
    )

    try {
      await adapter.fetchOrdersSince(
        { credentialsEnc: 'enc' } as never,
        new Date('2026-01-01T00:00:00.000Z'),
      )
      expect(fetchMock).toHaveBeenCalled()
      const calledUrl = String(fetchMock.mock.calls[0][0])
      expect(calledUrl).toContain('https://demo.myshopify.com/admin/api/2026-04/graphql.json')
      expect(calledUrl).not.toContain('2024-10')
    } finally {
      globalThis.fetch = prev
    }
  })

  it('capabilities.pushFulfillment est false jusqu’à implémentation', () => {
    const adapter = makeAdapter({ [OAUTH_STATE_SECRET]: 'k' })
    expect(adapter.capabilities.pushFulfillment).toBe(false)
    expect(adapter.capabilities.cancel).toBe(false)
  })
})
