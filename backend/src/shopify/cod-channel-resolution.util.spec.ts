import {
  pickCodApiChannelMode,
  resolveCodTableChannelIntegrationRef,
} from './cod-channel-resolution.util'

describe('pickCodApiChannelMode', () => {
  it('uses shopify when an active store exists', () => {
    expect(pickCodApiChannelMode(true)).toBe('shopify')
  })

  it('uses manual for storefront-only tenants', () => {
    expect(pickCodApiChannelMode(false)).toBe('manual')
  })
})

describe('resolveCodTableChannelIntegrationRef', () => {
  const shopify = { id: 'shop-ci', tenantId: 't1' }
  const manual = { id: 'manual-ci', tenantId: 't1' }

  it('prefers Shopify integration on mixed tenants', () => {
    expect(resolveCodTableChannelIntegrationRef(shopify, manual)).toEqual(shopify)
  })

  it('falls back to manual when Shopify is absent', () => {
    expect(resolveCodTableChannelIntegrationRef(null, manual)).toEqual(manual)
  })

  it('returns null when neither channel exists', () => {
    expect(resolveCodTableChannelIntegrationRef(null, null)).toBeNull()
  })
})
