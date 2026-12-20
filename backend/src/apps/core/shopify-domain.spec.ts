import { findShopifyLookalike, parseShopifyShopDomain } from '@afterlead/shared'

import { normalizeShopifyShopDomain } from './connection-requests.service'

describe('Shopify domain validation', () => {
  it('normalizes URL, case and handle-only input', () => {
    expect(normalizeShopifyShopDomain('https://Demo-Shop.myshopify.com/admin')).toBe(
      'demo-shop.myshopify.com',
    )
    expect(parseShopifyShopDomain('demo-shop')).toEqual({ ok: true, shop: 'demo-shop.myshopify.com' })
  })

  it('rejects custom domains', () => {
    expect(() => normalizeShopifyShopDomain('boutique.tn')).toThrow()
    expect(parseShopifyShopDomain('not a shop')).toEqual({ ok: false, reason: 'invalid' })
  })

  it('flags 0/o lookalikes and ignores the exact same shop', () => {
    expect(findShopifyLookalike('rdyxjm-bo.myshopify.com', ['rdyxjm-b0.myshopify.com'])).toBe(
      'rdyxjm-b0.myshopify.com',
    )
    expect(findShopifyLookalike('rdyxjm-b0.myshopify.com', ['rdyxjm-b0.myshopify.com'])).toBeNull()
  })
})
