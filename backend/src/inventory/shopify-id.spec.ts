import {
  locationIdsMatch,
  normalizeShopifyGidOrId,
  warehouseLocationMatches,
} from './shopify-id'

describe('shopify-id helpers', () => {
  it('normalizeShopifyGidOrId extracts digits from GID', () => {
    expect(normalizeShopifyGidOrId('gid://shopify/Location/778899')).toBe('778899')
    expect(normalizeShopifyGidOrId('778899')).toBe('778899')
    expect(normalizeShopifyGidOrId(778899)).toBe('778899')
  })

  it('locationIdsMatch equates GID and legacy', () => {
    expect(locationIdsMatch('gid://shopify/Location/42', '42')).toBe(true)
    expect(locationIdsMatch('42', 'gid://shopify/Location/42')).toBe(true)
    expect(locationIdsMatch('gid://shopify/Location/1', 'gid://shopify/Location/2')).toBe(
      false,
    )
  })

  it('warehouseLocationMatches accepts stored GID or legacy vs either form', () => {
    expect(
      warehouseLocationMatches('gid://shopify/Location/99', '99', '99'),
    ).toBe(true)
    expect(warehouseLocationMatches('99', 'gid://shopify/Location/99', null)).toBe(true)
    expect(warehouseLocationMatches('gid://shopify/Location/1', '2', '2')).toBe(false)
  })
})
