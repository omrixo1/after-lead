import {
  CONFIRMATIONS_FIXTURE_COUNTS,
  computeConfirmationsRates,
  computeUpsellMetrics,
  ratePct,
  speedBucket,
  workingMsBetween,
} from './confirmations-metrics'
import { confirmationRatePct } from '@afterlead/shared'

describe('confirmations-metrics (docs/METRICS.md)', () => {
  it('fixture 70 / 35 / 12 / 21 → taux exacts', () => {
    const rates = computeConfirmationsRates(CONFIRMATIONS_FIXTURE_COUNTS)
    expect(rates.confirmationGlobal).toBe(confirmationRatePct(35, 56, 2))
    expect(rates.deliveryGlobal).toBe(ratePct(12, 35))
    expect(rates.deliveryGlobal).toBe(34.29)
    expect(rates.deliveryAbsolute).toBe(ratePct(12, 33))
    expect(rates.deliveryAbsolute).toBe(36.36)
    expect(rates.conversionGlobal).toBe(ratePct(12, 70))
    expect(rates.conversionGlobal).toBe(17.14)
  })

  it('ratePct null si dénominateur 0', () => {
    expect(ratePct(5, 0)).toBeNull()
  })

  it('upsell rate = réalisés / proposées', () => {
    const m = computeUpsellMetrics({
      offersProposed: 20,
      upsellsDone: 5,
      avgConfirmedTotal: 120,
      avgOriginalTotal: 100,
      upsellRevenueDelivered: 200,
      deliveredCa: 1000,
      upsoldShipped: 8,
      upsoldDelivered: 4,
      pointsOrCommissionsPaid: 50,
    })
    expect(m.upsellRate).toBe(25)
    expect(m.basketLift).toBe(20) // (120−100)/100 = 20 %
    expect(m.contributionToCa).toBe(20)
    expect(m.upsellDeliveryRate).toBe(50)
    expect(m.upsellRoi).toBe(4) // 200 ÷ 50 = 4×
  })

  it('speed buckets bornes 15m / 60m / 3h', () => {
    expect(speedBucket(10 * 60_000)).toBe('lt15m')
    expect(speedBucket(30 * 60_000)).toBe('lt60m')
    expect(speedBucket(120 * 60_000)).toBe('lt3h')
    expect(speedBucket(200 * 60_000)).toBe('gte3h')
  })

  it('workingMsBetween ignore hors horaires', () => {
    // 08:00 → 10:00 Tunis un lundi, horaires 09–18 → ~1h ouvrée
    const from = new Date('2026-10-20T07:00:00.000Z') // 08:00 Tunis (UTC+1)
    const to = new Date('2026-10-20T09:00:00.000Z') // 10:00 Tunis
    const ms = workingMsBetween(from, to, {
      workdayStart: '09:00',
      workdayEnd: '18:00',
      timezone: 'Africa/Tunis',
    })
    expect(ms).toBeGreaterThanOrEqual(45 * 60_000)
    expect(ms).toBeLessThanOrEqual(75 * 60_000)
  })
})
