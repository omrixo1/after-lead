import { ConfigService } from '@nestjs/config'

import { OAUTH_STATE_SECRET, ShopifyAdapter } from './shopify.adapter'
import { SHOPIFY_WEBHOOK_TOPICS } from './shopify-webhook-sync'

const OLD = 'https://old.example.com/webhooks/shopify'
const NEW = 'https://new.example.com/webhooks/shopify'

describe('ShopifyAdapter.registerWebhooksDetailed URL change', () => {
  const connections = {
    markError: jest.fn(),
    markConnected: jest.fn(),
    noteLastError: jest.fn(),
    recordAuthFailure: jest.fn(),
    setLastRegisteredCallbackUrl: jest.fn(),
    setBootResyncError: jest.fn(),
    getById: jest.fn().mockResolvedValue({ id: 'c1', status: 'CONNECTED', lastError: null }),
  }
  const crypto = {
    decryptJson: jest.fn().mockReturnValue({
      accessToken: 'tok',
      shop: 'afterlead-test.myshopify.com',
    }),
  }

  function adapter() {
    return new ShopifyAdapter(
      connections as never,
      crypto as never,
      {
        get: (key: string) => {
          if (key === 'PUBLIC_API_URL') return 'https://new.example.com'
          if (key === 'SHOPIFY_API_VERSION') return '2026-10'
          if (key === OAUTH_STATE_SECRET) return 'k'
          return undefined
        },
      } as unknown as ConfigService,
    )
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('met à jour les callbacks quand PUBLIC_API_URL change, sans créer de doublons', async () => {
    const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        query?: string
        variables?: Record<string, unknown>
      }
      const q = body.query ?? ''

      if (q.includes('webhookSubscriptions(')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              webhookSubscriptions: {
                edges: SHOPIFY_WEBHOOK_TOPICS.map((topic, i) => ({
                  node: {
                    id: `gid://shopify/WebhookSubscription/${i}`,
                    topic,
                    format: 'JSON',
                    createdAt: '2026-10-12T00:00:00Z',
                    apiVersion: { handle: '2026-10' },
                    endpoint: { callbackUrl: OLD },
                  },
                })),
              },
            },
          }),
        }
      }

      if (q.includes('webhookSubscriptionUpdate')) {
        expect(body.variables?.callbackUrl).toBe(NEW)
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              webhookSubscriptionUpdate: {
                userErrors: [],
                webhookSubscription: { id: body.variables?.id },
              },
            },
          }),
        }
      }

      if (q.includes('webhookSubscriptionCreate')) {
        throw new Error('create should not be called when update succeeds')
      }

      if (q.includes('webhookSubscriptionDelete')) {
        throw new Error('delete should not be called without duplicates')
      }

      throw new Error(`unexpected query: ${q.slice(0, 80)}`)
    })

    const prev = globalThis.fetch
    globalThis.fetch = fetchMock as unknown as typeof fetch

    try {
      const result = await adapter().registerWebhooksDetailed({
        id: 'c1',
        credentialsEnc: 'enc',
      } as never)

      expect(result.callbackUrl).toBe(NEW)
      expect(result.results.every((r) => r.ok && r.action === 'update')).toBe(true)
      expect(connections.setLastRegisteredCallbackUrl).toHaveBeenCalledWith('c1', NEW)

      const updateCalls = fetchMock.mock.calls.filter(([, init]) =>
        String((init as RequestInit | undefined)?.body ?? '').includes('webhookSubscriptionUpdate'),
      )
      expect(updateCalls).toHaveLength(SHOPIFY_WEBHOOK_TOPICS.length)

      const createCalls = fetchMock.mock.calls.filter(([, init]) =>
        String((init as RequestInit | undefined)?.body ?? '').includes('webhookSubscriptionCreate'),
      )
      expect(createCalls).toHaveLength(0)
    } finally {
      globalThis.fetch = prev
    }
  })

  it('supprime les doublons (ancienne URL) après keep sur l’URL courante', async () => {
    const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { query?: string; variables?: Record<string, unknown> }
      const q = body.query ?? ''

      if (q.includes('webhookSubscriptions(')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              webhookSubscriptions: {
                edges: [
                  {
                    node: {
                      id: 'gid://keep',
                      topic: 'ORDERS_CREATE',
                      format: 'JSON',
                      apiVersion: { handle: '2026-10' },
                      endpoint: { callbackUrl: NEW },
                    },
                  },
                  {
                    node: {
                      id: 'gid://old-dupe',
                      topic: 'ORDERS_CREATE',
                      format: 'JSON',
                      apiVersion: { handle: '2026-10' },
                      endpoint: { callbackUrl: OLD },
                    },
                  },
                  ...(
                    [
                      'ORDERS_UPDATED',
                      'ORDERS_CANCELLED',
                      'PRODUCTS_CREATE',
                      'PRODUCTS_UPDATE',
                      'PRODUCTS_DELETE',
                      'APP_UNINSTALLED',
                      'INVENTORY_LEVELS_UPDATE',
                    ] as const
                  ).map((topic, i) => ({
                    node: {
                      id: `gid://ok-${i}`,
                      topic,
                      format: 'JSON',
                      apiVersion: { handle: '2026-10' },
                      endpoint: { callbackUrl: NEW },
                    },
                  })),
                ],
              },
            },
          }),
        }
      }

      if (q.includes('webhookSubscriptionDelete')) {
        expect(body.variables?.id).toBe('gid://old-dupe')
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              webhookSubscriptionDelete: {
                userErrors: [],
                deletedWebhookSubscriptionId: 'gid://old-dupe',
              },
            },
          }),
        }
      }

      if (q.includes('webhookSubscriptionCreate') || q.includes('webhookSubscriptionUpdate')) {
        throw new Error('unexpected mutate')
      }

      throw new Error(`unexpected query`)
    })

    const prev = globalThis.fetch
    globalThis.fetch = fetchMock as unknown as typeof fetch

    try {
      const result = await adapter().registerWebhooksDetailed({
        id: 'c1',
        credentialsEnc: 'enc',
      } as never)
      expect(result.results.every((r) => r.ok)).toBe(true)
      const deleteCalls = fetchMock.mock.calls.filter(([, init]) =>
        String((init as RequestInit | undefined)?.body ?? '').includes('webhookSubscriptionDelete'),
      )
      expect(deleteCalls).toHaveLength(1)
      expect(connections.setLastRegisteredCallbackUrl).toHaveBeenCalledWith('c1', NEW)
    } finally {
      globalThis.fetch = prev
    }
  })
})
