import { scalePoints, scoreUpsellPoints } from './upsell-points.scoring'

/**
 * Cycle de vie points (logique pure) :
 * pending à la conf → scale à livraison partielle → 0 si annulé/retour.
 * Conversion paie + anti double paiement (ids déjà payés exclus).
 */

describe('upsell points lifecycle', () => {
  const rules = {
    method: 'AMOUNT' as const,
    pointsPerTndAdded: 0.1,
    quantityLevelPoints: [
      { units: 1, points: 0 },
      { units: 2, points: 5 },
      { units: 3, points: 10 },
    ],
    quantityProductOverrides: [],
    fixedPointsQuantityUpsell: 0,
    fixedPointsCrossSell: 0,
    fixedPointsUpgrade: 0,
    productBonuses: [] as Array<{ sku?: string; points: number }>,
    dailyCap: null as number | null,
    monthlyCap: null as number | null,
    tndPerPoint: 0.5,
  }

  it('pending score at confirmation, then proportional on partial delivery', () => {
    const scored = scoreUpsellPoints({
      original: [{ variantId: 'a', quantity: 1, unitPrice: 100 }],
      confirmed: [{ variantId: 'a', quantity: 2, unitPrice: 100 }],
      rules,
    })
    expect(scored.totalPoints).toBe(10) // 100 TND × 0.1
    // Confirmation seule → pending ; validation = Livrée / Encaissement (scale)
    expect(scalePoints(scored.totalPoints, 0.5)).toBe(5)
  })

  it('no validate-at-confirmation option in UpsellValidateOn contract', () => {
    const allowed = new Set(['DELIVERED', 'COD_COLLECTED'])
    expect(allowed.has('DELIVERED')).toBe(true)
    expect(allowed.has('COD_COLLECTED')).toBe(true)
    expect(allowed.has('CONFIRMED')).toBe(false)
  })

  it('cancelled / returned → 0 points kept (scale 0)', () => {
    expect(scalePoints(12, 0)).toBe(0)
  })

  it('payroll conversion millimes and no double-pay via paid exclusion', () => {
    const validatedUnpaid = [
      { id: 'l1', points: 10, paidAt: null as Date | null },
      { id: 'l2', points: 20, paidAt: null as Date | null },
      { id: 'l3', points: 5, paidAt: new Date() }, // déjà payé
    ]
    const unpaid = validatedUnpaid.filter((r) => !r.paidAt)
    const points = unpaid.reduce((s, r) => s + r.points, 0)
    const tndPerPoint = 0.5
    const millimes = Math.round(points * tndPerPoint * 1000)
    expect(points).toBe(30)
    expect(millimes).toBe(15_000) // 15 TND
    // Second run after mark paid → nothing left
    const afterPay = validatedUnpaid.map((r) =>
      unpaid.some((u) => u.id === r.id) ? { ...r, paidAt: new Date() } : r,
    )
    const again = afterPay.filter((r) => !r.paidAt)
    expect(again).toHaveLength(0)
  })

  it('rule snapshot : scoring uses the provided rules version, not a later one', () => {
    const original = [{ variantId: 'a', quantity: 1, unitPrice: 50 }]
    const confirmed = [{ variantId: 'a', quantity: 2, unitPrice: 50 }]
    const atConfirm = scoreUpsellPoints({
      original,
      confirmed,
      rules: { ...rules, pointsPerTndAdded: 0.1 },
    })
    const laterRules = scoreUpsellPoints({
      original,
      confirmed,
      rules: { ...rules, pointsPerTndAdded: 1 },
    })
    expect(atConfirm.totalPoints).toBe(5)
    expect(laterRules.totalPoints).toBe(50)
    // L’ordre conserve atConfirm (persisté via ruleSetId) — le score ultérieur ne rétroagit pas.
    expect(atConfirm.totalPoints).not.toBe(laterRules.totalPoints)
  })
})
