import { computeSellDelta, parseUtmFromLandingSite, parseUtmFromWooMeta } from './sell-delta'

describe('computeSellDelta', () => {
  it('detects upsell, cross-sell and down-sell', () => {
    const original = [
      { variantId: 'a', quantity: 1, unitPrice: 100 },
      { variantId: 'b', quantity: 2, unitPrice: 50 },
    ]
    const confirmed = [
      { variantId: 'a', quantity: 3, unitPrice: 100 }, // +2 upsell = 200
      { variantId: 'c', quantity: 1, unitPrice: 80 }, // cross = 80
      // b removed → down 100
    ]
    expect(computeSellDelta(original, confirmed)).toEqual({
      upsellAmount: 200,
      crossSellAmount: 80,
      downSellAmount: 100,
    })
  })

  it('returns zeros when unchanged', () => {
    const lines = [{ sku: 'x', quantity: 1, unitPrice: 10 }]
    expect(computeSellDelta(lines, lines)).toEqual({
      upsellAmount: 0,
      crossSellAmount: 0,
      downSellAmount: 0,
    })
  })
})

describe('UTM parsers', () => {
  it('parses landing_site query', () => {
    expect(parseUtmFromLandingSite('https://shop.tn/?utm_source=fb&utm_medium=cpc&utm_campaign=spring')).toEqual({
      utmSource: 'fb',
      utmMedium: 'cpc',
      utmCampaign: 'spring',
    })
  })

  it('parses Woo meta', () => {
    expect(
      parseUtmFromWooMeta([
        { key: 'utm_source', value: 'ig' },
        { key: '_wc_order_attribution_utm_medium', value: 'social' },
      ]),
    ).toEqual({ utmSource: 'ig', utmMedium: 'social', utmCampaign: null })
  })
})
