import { ConfigService } from '@nestjs/config'

import { OAUTH_STATE_SECRET, ShopifyAdapter } from './shopify.adapter'

describe('ShopifyAdapter.disconnect hygiene', () => {
  it('supprime webhooks, révoque le token, wipe accessToken', async () => {
    const wipeAccessToken = jest.fn().mockResolvedValue({})
    const connections = { wipeAccessToken }
    const crypto = {
      decryptJson: jest.fn().mockReturnValue({
        accessToken: 'shpat_x',
        clientSecret: 'sec',
        clientId: 'cid',
        shop: 'demo.myshopify.com',
      }),
    }
    const adapter = new ShopifyAdapter(
      connections as never,
      crypto as never,
      {
        get: (k: string) => (k === OAUTH_STATE_SECRET ? 'oauth-secret' : '2026-10'),
      } as unknown as ConfigService,
    )

    const fetchMock = jest
      .fn()
      // list subscriptions
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            webhookSubscriptions: {
              edges: [
                {
                  node: {
                    id: 'gid://shopify/WebhookSubscription/1',
                    topic: 'ORDERS_CREATE',
                    endpoint: { callbackUrl: 'https://api.example.com/webhooks/shopify' },
                  },
                },
              ],
            },
          },
        }),
      })
      // delete mutation
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: { webhookSubscriptionDelete: { userErrors: [], deletedWebhookSubscriptionId: '1' } },
        }),
      })
      // revoke
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) })

    const prev = globalThis.fetch
    globalThis.fetch = fetchMock as unknown as typeof fetch
    try {
      await adapter.disconnect({
        id: 'c1',
        credentialsEnc: 'enc',
        externalAccountId: 'demo.myshopify.com',
      } as never)
      expect(fetchMock).toHaveBeenCalled()
      const revokeCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('api_permissions'))
      expect(revokeCall?.[1]?.method).toBe('DELETE')
      expect(wipeAccessToken).toHaveBeenCalledWith('c1')
    } finally {
      globalThis.fetch = prev
    }
  })
})
