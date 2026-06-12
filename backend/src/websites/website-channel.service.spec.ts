import {
  extractStorefrontWebsiteIdFromShopDomain,
  legacyStorefrontShopDomain,
  websiteStorefrontShopDomain,
} from './website-channel.service'

describe('websiteStorefrontShopDomain', () => {
  it('uses canonical myshopify.com suffix', () => {
    expect(websiteStorefrontShopDomain('abc123')).toBe(
      'storefront-abc123.myshopify.com',
    )
  })
})

describe('extractStorefrontWebsiteIdFromShopDomain', () => {
  it('parses canonical storefront domains', () => {
    expect(
      extractStorefrontWebsiteIdFromShopDomain('storefront-abc123.myshopify.com'),
    ).toBe('abc123')
  })

  it('parses legacy storefront domains', () => {
    expect(extractStorefrontWebsiteIdFromShopDomain(legacyStorefrontShopDomain('xyz'))).toBe(
      'xyz',
    )
  })

  it('returns null for Shopify shop domains', () => {
    expect(extractStorefrontWebsiteIdFromShopDomain('boutique.myshopify.com')).toBeNull()
  })
})
