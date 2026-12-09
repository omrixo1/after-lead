import { mapChannelProductStatus } from './inventory.types'

describe('mapChannelProductStatus', () => {
  it('maps Shopify ACTIVE → ACTIVE', () => {
    expect(mapChannelProductStatus('ACTIVE')).toBe('ACTIVE')
  })

  it('maps Shopify ARCHIVED → ARCHIVED', () => {
    expect(mapChannelProductStatus('ARCHIVED')).toBe('ARCHIVED')
  })

  it('maps Shopify DRAFT → DRAFT', () => {
    expect(mapChannelProductStatus('DRAFT')).toBe('DRAFT')
  })

  it('defaults missing/unknown to ACTIVE', () => {
    expect(mapChannelProductStatus(null)).toBe('ACTIVE')
    expect(mapChannelProductStatus(undefined)).toBe('ACTIVE')
  })
})
