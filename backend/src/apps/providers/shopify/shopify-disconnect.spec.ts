import { ConfigService } from '@nestjs/config'

import { OAUTH_STATE_SECRET, ShopifyAdapter } from './shopify.adapter'

describe('ShopifyAdapter.disconnect / revoke', () => {
  it('en Jest : wipe local seulement (aucun fetch Shopify)', async () => {
    const wipeAccessToken = jest.fn().mockResolvedValue({})
    const connections = { wipeAccessToken, noteLastError: jest.fn(), recordAuthFailure: jest.fn() }
    const crypto = {
      decryptJson: jest.fn().mockReturnValue({
        accessToken: 'shpat_x',
        clientSecret: 'sec',
        clientId: 'cid',
        shop: 'afterlead-test.myshopify.com',
      }),
    }
    const adapter = new ShopifyAdapter(
      connections as never,
      crypto as never,
      {
        get: (k: string) => (k === OAUTH_STATE_SECRET ? 'oauth-secret' : '2026-10'),
      } as unknown as ConfigService,
    )
    const fetchMock = jest.fn()
    const prev = globalThis.fetch
    globalThis.fetch = fetchMock as unknown as typeof fetch
    try {
      await adapter.disconnect({
        id: 'c1',
        credentialsEnc: 'enc',
        externalAccountId: 'afterlead-test.myshopify.com',
      } as never)
      expect(fetchMock).not.toHaveBeenCalled()
      expect(wipeAccessToken).toHaveBeenCalledWith('c1')
    } finally {
      globalThis.fetch = prev
    }
  })

  it('revokeAccessToken : DELETE api_permissions (fetch mocké)', async () => {
    const adapter = new ShopifyAdapter(
      { wipeAccessToken: jest.fn() } as never,
      { decryptJson: jest.fn() } as never,
      {
        get: (k: string) => (k === OAUTH_STATE_SECRET ? 'oauth-secret' : '2026-10'),
      } as unknown as ConfigService,
    )
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) })
    const prev = globalThis.fetch
    globalThis.fetch = fetchMock as unknown as typeof fetch
    try {
      await adapter.revokeAccessToken('e2e-demo.myshopify.com', 'shpat_fake')
      expect(fetchMock).toHaveBeenCalled()
      const [url, init] = fetchMock.mock.calls[0]
      expect(String(url)).toContain('api_permissions')
      expect(init?.method).toBe('DELETE')
      expect(init?.headers?.['X-Shopify-Access-Token']).toBe('shpat_fake')
    } finally {
      globalThis.fetch = prev
    }
  })
})
