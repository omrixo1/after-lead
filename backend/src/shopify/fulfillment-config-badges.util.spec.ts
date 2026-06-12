import { shouldShowFulfillmentConfigBadges } from './fulfillment-config-badges.util'

describe('shouldShowFulfillmentConfigBadges', () => {
  it('returns false when all configs share LIVRAISON_INTERNE', () => {
    expect(
      shouldShowFulfillmentConfigBadges([
        'LIVRAISON_INTERNE',
        'LIVRAISON_INTERNE',
        'LIVRAISON_INTERNE',
        'LIVRAISON_INTERNE',
        'LIVRAISON_INTERNE',
      ]),
    ).toBe(false)
  })

  it('returns true when tenant has INTERNE and FC types', () => {
    expect(
      shouldShowFulfillmentConfigBadges([
        'LIVRAISON_INTERNE',
        'FULFILLMENT_CENTER',
      ]),
    ).toBe(true)
  })

  it('returns false for a single config type', () => {
    expect(shouldShowFulfillmentConfigBadges(['LIVRAISON_EXTERNE'])).toBe(false)
  })
})
