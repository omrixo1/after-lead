import { scoreUpsellPoints, scalePoints } from './upsell-points.scoring'

const baseRules = {
  pointsPerTndAdded: 0.1, // 1 pt / 10 TND
  fixedPointsQuantityUpsell: 2,
  fixedPointsCrossSell: 5,
  fixedPointsUpgrade: 3,
  productBonuses: [] as Array<{ variantId?: string; points: number }>,
  dailyCap: null as number | null,
  monthlyCap: null as number | null,
  tndPerPoint: 0.1,
}

describe('scoreUpsellPoints', () => {
  it('classifie quantité / cross / down et calcule points', () => {
    const scored = scoreUpsellPoints({
      original: [
        { variantId: 'a', quantity: 1, unitPrice: 100 },
        { variantId: 'b', quantity: 1, unitPrice: 50 },
      ],
      confirmed: [
        { variantId: 'a', quantity: 2, unitPrice: 100 },
        { variantId: 'c', quantity: 1, unitPrice: 40 },
      ],
      rules: baseRules,
    })
    expect(scored.delta.upsellAmount).toBe(100)
    expect(scored.delta.crossSellAmount).toBe(40)
    expect(scored.delta.downSellAmount).toBe(50)
    expect(scored.delta.netValueAdded).toBe(90)
    const qty = scored.lines.find((l) => l.kind === 'QUANTITY_UPSELL')
    const cross = scored.lines.find((l) => l.kind === 'CROSS_SELL')
    expect(qty?.points).toBeGreaterThan(0)
    expect(cross?.points).toBeGreaterThan(0)
    // Remise implicite (down) réduit les points proportionnellement
    expect(scored.totalPoints).toBeLessThan(
      100 * 0.1 + 2 + 40 * 0.1 + 5,
    )
  })

  it('une remise agent réduit les points', () => {
    const full = scoreUpsellPoints({
      original: [{ variantId: 'a', quantity: 1, unitPrice: 100 }],
      confirmed: [
        { variantId: 'a', quantity: 1, unitPrice: 100 },
        { variantId: 'b', quantity: 1, unitPrice: 50 },
      ],
      rules: baseRules,
    })
    const discounted = scoreUpsellPoints({
      original: [{ variantId: 'a', quantity: 1, unitPrice: 100 }],
      confirmed: [
        { variantId: 'a', quantity: 1, unitPrice: 70 },
        { variantId: 'b', quantity: 1, unitPrice: 50 },
      ],
      rules: baseRules,
    })
    expect(discounted.delta.netValueAdded).toBe(20)
    expect(discounted.totalPoints).toBeLessThan(full.totalPoints)
  })

  it('applique le plafond journalier', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', quantity: 1, unitPrice: 10 }],
      confirmed: [
        { variantId: 'a', quantity: 1, unitPrice: 10 },
        { variantId: 'b', quantity: 1, unitPrice: 500 },
      ],
      rules: { ...baseRules, dailyCap: 5 },
      usedDaily: 0,
    })
    expect(scored.capped).toBe(true)
    expect(scored.totalPoints).toBeLessThanOrEqual(5)
  })

  it('bonus produit + montée en gamme', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'v1', productId: 'p1', quantity: 1, unitPrice: 40 }],
      confirmed: [{ variantId: 'v2', productId: 'p1', quantity: 1, unitPrice: 70 }],
      rules: {
        ...baseRules,
        productBonuses: [{ variantId: 'v2', points: 20 }],
      },
    })
    expect(scored.delta.upgradeAmount).toBe(30)
    expect(scored.lines.some((l) => l.kind === 'UPGRADE')).toBe(true)
    expect(scored.lines.some((l) => l.kind === 'PRODUCT_BONUS' && l.points === 20)).toBe(
      true,
    )
  })

  it('livraison partielle proportionnelle', () => {
    expect(scalePoints(10, 0.5)).toBe(5)
    expect(scalePoints(10, 0)).toBe(0)
    expect(scalePoints(10, 1)).toBe(10)
  })
})
