import { ConfigService } from '@nestjs/config'
import { createHmac } from 'crypto'

import { OAUTH_STATE_SECRET, ShopifyAdapter, verifyShopifyOAuthQuery } from './shopify.adapter'

const SECRET = 'install-unit-secret'
const CLIENT_SECRET = 'shopify-client-secret'

function signQuery(query: Record<string, string>, secret: string) {
  const entries = Object.entries(query)
    .filter(([k]) => k !== 'hmac' && k !== 'signature')
    .sort(([a], [b]) => a.localeCompare(b))
  const message = entries.map(([k, v]) => `${k}=${v}`).join('&')
  return createHmac('sha256', secret).update(message).digest('hex')
}

describe('Shopify beginInstallFromShopifyQuery', () => {
  it('404 si boutique non enregistrée', async () => {
    const connections = {
      findByProviderAccount: jest.fn().mockResolvedValue(null),
    }
    const config = {
      get: (key: string) => (key === OAUTH_STATE_SECRET ? SECRET : 'https://api.example.com'),
    } as unknown as ConfigService
    const adapter = new ShopifyAdapter(connections as never, {} as never, config)
    const result = await adapter.beginInstallFromShopifyQuery({
      shop: 'unknown.myshopify.com',
      hmac: 'x',
      timestamp: '1',
    })
    expect(result).toMatchObject({ status: 404 })
  })

  it('401 si HMAC invalide', async () => {
    const connections = {
      findByProviderAccount: jest.fn().mockResolvedValue({
        id: 'c1',
        tenantId: 't1',
        name: 'Shop',
        status: 'PENDING',
        credentialsEnc: 'enc',
        settings: {},
      }),
    }
    const crypto = {
      decryptJson: jest.fn().mockReturnValue({
        clientId: 'cid',
        clientSecret: CLIENT_SECRET,
        oauthState: 'nonce',
        shop: 'demo.myshopify.com',
      }),
    }
    const config = {
      get: (key: string) => {
        if (key === OAUTH_STATE_SECRET) return SECRET
        if (key === 'PUBLIC_API_URL') return 'https://api.example.com'
        return undefined
      },
    } as unknown as ConfigService
    const adapter = new ShopifyAdapter(connections as never, crypto as never, config)
    const result = await adapter.beginInstallFromShopifyQuery({
      shop: 'demo.myshopify.com',
      hmac: 'bad',
      timestamp: '1',
    })
    expect(result).toMatchObject({ status: 401 })
  })

  it('redirige vers authorize avec redirect_uri exact', async () => {
    const connections = {
      findByProviderAccount: jest.fn().mockResolvedValue({
        id: 'c1',
        tenantId: 't1',
        name: 'Shop',
        status: 'PENDING',
        credentialsEnc: 'enc',
        settings: {},
      }),
      createPending: jest.fn(),
    }
    const crypto = {
      decryptJson: jest.fn().mockReturnValue({
        clientId: 'cid',
        clientSecret: CLIENT_SECRET,
        oauthState: 'nonce',
        shop: 'demo.myshopify.com',
      }),
    }
    const config = {
      get: (key: string) => {
        if (key === OAUTH_STATE_SECRET) return SECRET
        if (key === 'PUBLIC_API_URL') return 'https://afterlead-dev.ngrok-free.app'
        return undefined
      },
    } as unknown as ConfigService
    const adapter = new ShopifyAdapter(connections as never, crypto as never, config)
    const query: Record<string, string> = {
      shop: 'demo.myshopify.com',
      timestamp: '1700000000',
    }
    query.hmac = signQuery(query, CLIENT_SECRET)
    expect(verifyShopifyOAuthQuery(query, CLIENT_SECRET)).toBe(true)

    const result = await adapter.beginInstallFromShopifyQuery(query)
    expect('authorizeUrl' in result).toBe(true)
    if (!('authorizeUrl' in result)) return
    const url = new URL(result.authorizeUrl)
    expect(url.origin + url.pathname).toBe('https://demo.myshopify.com/admin/oauth/authorize')
    expect(url.searchParams.get('client_id')).toBe('cid')
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://afterlead-dev.ngrok-free.app/apps/shopify/callback',
    )
    // Scopes alignés sur DEFAULT_SHOPIFY_SCOPES (read_inventory = sync entrante,
    // write_inventory = envoi du stock After Lead → boutique).
    expect(url.searchParams.get('scope')).toBe(
      'read_orders,write_orders,read_products,read_inventory,write_inventory,write_merchant_managed_fulfillment_orders,unauthenticated_read_product_listings,read_themes',
    )
    expect(url.searchParams.get('state')).toBeTruthy()
  })
})
