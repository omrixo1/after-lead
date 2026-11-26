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
    const d = computeSellDelta(original, confirmed)
    expect(d.upsellAmount).toBe(200)
    expect(d.crossSellAmount).toBe(80)
    expect(d.downSellAmount).toBe(100)
    expect(d.upgradeAmount).toBe(0)
    // 380 − 200 = 180
    expect(d.valueAdded).toBe(180)
    expect(d.netValueAdded).toBe(180)
  })

  it('an agent tag decides the class of a NEW line: another variant of an ordered product is an upsell, not a cross-sell', () => {
    const original = [{ variantId: 'a1', productId: 'pa', quantity: 1, unitPrice: 100 }]
    const confirmed = [
      { variantId: 'a1', productId: 'pa', quantity: 1, unitPrice: 100 },
      // Another colour of the same product, added by the agent in « + Ajouter ».
      { variantId: 'a2', productId: 'pa', quantity: 2, unitPrice: 40, source: 'upsell' as const },
      { variantId: 'c', productId: 'pc', quantity: 1, unitPrice: 30, source: 'cross_sell' as const },
    ]
    const d = computeSellDelta(original, confirmed)
    expect(d.upsellAmount).toBe(80)
    expect(d.crossSellAmount).toBe(30)
    expect(d.upgradeAmount).toBe(0)
    expect(d.valueAdded).toBe(110)
  })

  it('without tags (shop orders, old lines) the classification is unchanged', () => {
    const original = [{ variantId: 'a1', productId: 'pa', quantity: 1, unitPrice: 100 }]
    const confirmed = [
      { variantId: 'a1', productId: 'pa', quantity: 1, unitPrice: 100 },
      { variantId: 'c', productId: 'pc', quantity: 1, unitPrice: 30 },
    ]
    const d = computeSellDelta(original, confirmed)
    expect(d.upsellAmount).toBe(0)
    expect(d.crossSellAmount).toBe(30)
  })

  it('returns zeros when unchanged', () => {
    const lines = [{ sku: 'x', quantity: 1, unitPrice: 10 }]
    expect(computeSellDelta(lines, lines)).toEqual({
      upsellAmount: 0,
      crossSellAmount: 0,
      upgradeAmount: 0,
      downSellAmount: 0,
      valueAdded: 0,
      netValueAdded: 0,
    })
  })

  it('détecte montée en gamme (même produit, variante plus chère)', () => {
    const d = computeSellDelta(
      [{ variantId: 'v1', productId: 'p1', quantity: 1, unitPrice: 50 }],
      [{ variantId: 'v2', productId: 'p1', quantity: 1, unitPrice: 80 }],
    )
    expect(d.upgradeAmount).toBe(30)
    expect(d.crossSellAmount).toBe(0)
    expect(d.netValueAdded).toBe(30)
  })

  it('une remise agent réduit netValueAdded', () => {
    const d = computeSellDelta(
      [{ variantId: 'a', quantity: 1, unitPrice: 100 }],
      [
        { variantId: 'a', quantity: 1, unitPrice: 80 }, // -20
        { variantId: 'b', quantity: 1, unitPrice: 30 }, // +30 cross
      ],
    )
    expect(d.crossSellAmount).toBe(30)
    expect(d.valueAdded).toBe(10)
    expect(d.netValueAdded).toBe(10)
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
