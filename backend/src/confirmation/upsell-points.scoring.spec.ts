import {
  defaultExtraUnitPoints,
  parseExtraUnitPoints,
  parseQuantityLevels,
  pointsForQuantity,
  scoreUpsellPoints,
  scalePoints,
  serializeQuantityLevelsJson,
  type UpsellRuleSnapshot,
} from './upsell-points.scoring'

const baseRules: UpsellRuleSnapshot = {
  method: 'AMOUNT',
  pointsPerTndAdded: 0.1, // 1 pt / 10 TND
  quantityLevelPoints: [
    { units: 1, points: 0 },
    { units: 2, points: 5 },
    { units: 3, points: 10 },
  ],
  extraUnitPoints: null,
  quantityProductOverrides: [],
  fixedPointsQuantityUpsell: 2,
  fixedPointsCrossSell: 5,
  fixedPointsUpgrade: 3,
  productBonuses: [],
  dailyCap: null,
  monthlyCap: null,
  tndPerPoint: 0.1,
}

describe('scoreUpsellPoints AMOUNT', () => {
  it('awards points on net value added only (never negative)', () => {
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
    // before 150, after 240 → net 90 → 9 pts + fixed qty (2) + fixed cross (5)
    expect(scored.breakdown.method).toBe('AMOUNT')
    expect(scored.breakdown.before.subtotal).toBe(150)
    expect(scored.breakdown.after.subtotal).toBe(240)
    expect(scored.delta.netValueAdded).toBe(90)
    const base = scored.lines.find(
      (l) => l.kind === 'QUANTITY_UPSELL' && !l.meta?.fixed,
    )
    expect(base?.points).toBe(9)
    expect(base?.addedValueTnd).toBe(90)
    expect(scored.totalPoints).toBe(9 + 2 + 5)
  })

  it('never awards negative points when total drops', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', quantity: 1, unitPrice: 100 }],
      confirmed: [{ variantId: 'a', quantity: 1, unitPrice: 70 }],
      rules: { ...baseRules, fixedPointsQuantityUpsell: 0, fixedPointsCrossSell: 0 },
    })
    expect(scored.totalPoints).toBe(0)
    expect(scored.breakdown.points).toBe(0)
  })

  it('applique le plafond journalier', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', quantity: 1, unitPrice: 10 }],
      confirmed: [
        { variantId: 'a', quantity: 1, unitPrice: 10 },
        { variantId: 'b', quantity: 1, unitPrice: 500 },
      ],
      rules: { ...baseRules, dailyCap: 5, fixedPointsCrossSell: 0, fixedPointsQuantityUpsell: 0 },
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
        fixedPointsQuantityUpsell: 0,
        fixedPointsCrossSell: 0,
        productBonuses: [{ variantId: 'v2', points: 20 }],
      },
    })
    expect(scored.delta.upgradeAmount).toBe(30)
    expect(scored.lines.some((l) => l.kind === 'UPGRADE')).toBe(true)
    expect(scored.lines.some((l) => l.kind === 'PRODUCT_BONUS' && l.points === 20)).toBe(
      true,
    )
    // net 30 → 3 pts + upgrade fixed 3 + product 20
    expect(scored.totalPoints).toBe(3 + 3 + 20)
  })
})

describe('scoreUpsellPoints QUANTITY', () => {
  const qtyRules: UpsellRuleSnapshot = {
    ...baseRules,
    method: 'QUANTITY',
    fixedPointsQuantityUpsell: 0,
    fixedPointsCrossSell: 0,
    fixedPointsUpgrade: 0,
  }

  it('×2 → ×3 = 5 points', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', productId: 'p1', quantity: 2, unitPrice: 10 }],
      confirmed: [{ variantId: 'a', productId: 'p1', quantity: 3, unitPrice: 10 }],
      rules: qtyRules,
    })
    expect(scored.totalPoints).toBe(5)
  })

  it('×1 → ×3 = 10 points', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', productId: 'p1', quantity: 1, unitPrice: 10 }],
      confirmed: [{ variantId: 'a', productId: 'p1', quantity: 3, unitPrice: 10 }],
      rules: qtyRules,
    })
    expect(scored.breakdown.method).toBe('QUANTITY')
    expect(scored.totalPoints).toBe(10)
  })

  it('×3 → ×5 = 10 points (open-ended extra units)', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', productId: 'p1', quantity: 3, unitPrice: 10 }],
      confirmed: [{ variantId: 'a', productId: 'p1', quantity: 5, unitPrice: 10 }],
      rules: qtyRules,
    })
    // last level ×3=10; 2 extra units × 5 (default last step) = 10 → after=20; earned=10
    expect(scored.totalPoints).toBe(10)
  })

  it('×3 → ×3 = 0 (no upsell)', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', productId: 'p1', quantity: 3, unitPrice: 10 }],
      confirmed: [{ variantId: 'a', productId: 'p1', quantity: 3, unitPrice: 10 }],
      rules: qtyRules,
    })
    expect(scored.totalPoints).toBe(0)
  })

  it('×3 → ×2 = 0 (down-sell never negative)', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', productId: 'p1', quantity: 3, unitPrice: 10 }],
      confirmed: [{ variantId: 'a', productId: 'p1', quantity: 2, unitPrice: 10 }],
      rules: qtyRules,
    })
    expect(scored.totalPoints).toBe(0)
  })

  it('newly added product at ×2 = 5 points', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', productId: 'p1', quantity: 1, unitPrice: 10 }],
      confirmed: [
        { variantId: 'a', productId: 'p1', quantity: 1, unitPrice: 10 },
        { variantId: 'b', productId: 'p2', quantity: 2, unitPrice: 5 },
      ],
      rules: qtyRules,
    })
    expect(scored.totalPoints).toBe(5)
  })

  it('uses product override levels', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', productId: 'p1', quantity: 1, unitPrice: 10 }],
      confirmed: [{ variantId: 'a', productId: 'p1', quantity: 2, unitPrice: 10 }],
      rules: {
        ...qtyRules,
        quantityProductOverrides: [
          {
            productId: 'p1',
            levels: [
              { units: 1, points: 0 },
              { units: 2, points: 20 },
            ],
          },
        ],
      },
    })
    expect(scored.totalPoints).toBe(20)
  })

  it('uses explicit extraUnitPoints above the highest level', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', productId: 'p1', quantity: 3, unitPrice: 10 }],
      confirmed: [{ variantId: 'a', productId: 'p1', quantity: 5, unitPrice: 10 }],
      rules: { ...qtyRules, extraUnitPoints: 7 },
    })
    // ×3=10 + 2×7 = 24 → earned 14
    expect(scored.totalPoints).toBe(14)
  })
})

describe('pointsForQuantity', () => {
  const levels = [
    { units: 1, points: 0 },
    { units: 2, points: 5 },
    { units: 3, points: 10 },
  ]
  it('matches exact levels and extrapolates above with default last step', () => {
    expect(pointsForQuantity(0, levels)).toBe(0)
    expect(pointsForQuantity(1, levels)).toBe(0)
    expect(pointsForQuantity(2, levels)).toBe(5)
    expect(pointsForQuantity(3, levels)).toBe(10)
    expect(pointsForQuantity(5, levels)).toBe(20) // 10 + 2×5
    expect(defaultExtraUnitPoints(levels)).toBe(5)
  })

  it('uses explicit extraUnitPoints when provided', () => {
    expect(pointsForQuantity(5, levels, 3)).toBe(16) // 10 + 2×3
  })
})

describe('quantity levels JSON wrap', () => {
  it('parses legacy array and wrapped object', () => {
    const legacy = [
      { units: 1, points: 0 },
      { units: 2, points: 5 },
    ]
    expect(parseQuantityLevels(legacy)).toEqual(legacy)
    expect(parseExtraUnitPoints(legacy)).toBeNull()
    const wrapped = { levels: legacy, extraUnitPoints: 4 }
    expect(parseQuantityLevels(wrapped)).toEqual(legacy)
    expect(parseExtraUnitPoints(wrapped)).toBe(4)
    expect(serializeQuantityLevelsJson(legacy, 4)).toEqual(wrapped)
    expect(serializeQuantityLevelsJson(legacy, null)).toEqual(legacy)
  })
})

describe('scalePoints', () => {
  it('livraison partielle proportionnelle', () => {
    expect(scalePoints(10, 0.5)).toBe(5)
    expect(scalePoints(10, 0)).toBe(0)
    expect(scalePoints(10, 1)).toBe(10)
  })
})
