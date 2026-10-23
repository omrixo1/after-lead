import {
  allocateExtraCosts,
  autoMatchRemittance,
  computeCommission,
  computePayrollNet,
  computePl,
  weightedAverageCost,
  agingBucket,
} from './finance-math'
import { dinarsToMillimes } from './money'

describe('finance money / math', () => {
  it('convertit dinars → millimes sans float drift', () => {
    expect(dinarsToMillimes(7)).toBe(7000)
    expect(dinarsToMillimes(7.5)).toBe(7500)
    expect(dinarsToMillimes('12.345')).toBe(12345)
    expect(dinarsToMillimes(0.001)).toBe(1)
  })

  it('P&L : CA, encaissé, à encaisser, net, marge', () => {
    const pl = computePl({
      orders: [
        { status: 'DELIVERED', total: 100, deliveryFee: 7, cogsMillimes: 40_000 },
        { status: 'PAID', total: 200, codCollectedAmount: 180, deliveryFee: 7, cogsMillimes: 80_000 },
        { status: 'PENDING', total: 50, cogsMillimes: 10_000 },
      ],
      expensesMillimes: 10_000,
      payrollMillimes: 5_000,
    })
    // CA = 100+200 = 300 TND = 300_000
    expect(pl.revenueDeliveredMillimes).toBe(300_000)
    // Encaissé = 180
    expect(pl.collectedMillimes).toBe(180_000)
    // À encaisser = DELIVERED non PAID = 100
    expect(pl.toCollectMillimes).toBe(100_000)
    expect(pl.cogsMillimes).toBe(120_000)
    expect(pl.shippingCostMillimes).toBe(14_000)
    // net = 300k - 120k - 14k - 10k - 5k = 151k
    expect(pl.netMillimes).toBe(151_000)
    expect(pl.marginPct).toBe(50.3)
  })

  it('matching auto par référence carrier', () => {
    const hits = autoMatchRemittance({
      reference: 'NID-42',
      amountMillimes: 50_000,
      candidates: [
        { orderId: 'a', refs: ['nid-42'], expectedMillimes: 50_000 },
        { orderId: 'b', refs: ['other'], expectedMillimes: 50_000 },
      ],
    })
    expect(hits).toEqual([{ orderId: 'a', amountMillimes: 50_000 }])
  })

  it('matching auto par montant unique si pas de ref', () => {
    const hits = autoMatchRemittance({
      reference: null,
      amountMillimes: 99_000,
      candidates: [
        { orderId: 'a', refs: [], expectedMillimes: 50_000 },
        { orderId: 'b', refs: [], expectedMillimes: 99_000 },
      ],
    })
    expect(hits).toEqual([{ orderId: 'b', amountMillimes: 99_000 }])
  })

  it('commissions + paliers + net paie', () => {
    const c = computeCommission({
      confirmedCount: 10,
      deliveredCount: 8,
      perConfirmedMillimes: 500,
      perDeliveredMillimes: 1000,
      bonusTiers: [
        { minDelivered: 5, bonusMillimes: 2000 },
        { minDelivered: 10, bonusMillimes: 5000 },
      ],
    })
    expect(c.commissionsMillimes).toBe(10 * 500 + 8 * 1000)
    expect(c.bonusMillimes).toBe(2000)
    expect(
      computePayrollNet({
        baseMillimes: 100_000,
        commissionsMillimes: c.commissionsMillimes,
        bonusMillimes: c.bonusMillimes,
        advancesMillimes: 10_000,
      }),
    ).toBe(100_000 + 13_000 + 2_000 - 10_000)
  })

  it('répartition frais annexes + moyenne pondérée', () => {
    const landed = allocateExtraCosts(
      [
        { qty: 10, unitCostMillimes: 1000 },
        { qty: 10, unitCostMillimes: 2000 },
      ],
      2000,
    )
    expect(landed[0]).toBe(1000 + 100)
    expect(landed[1]).toBe(2000 + 100)
    expect(
      weightedAverageCost({
        oldQty: 10,
        oldCostMillimes: 1000,
        recvQty: 10,
        landedUnitCostMillimes: 1200,
      }),
    ).toBe(1100)
  })

  it('aging buckets', () => {
    const now = new Date('2026-10-23T12:00:00Z')
    expect(agingBucket(new Date('2026-10-20T12:00:00Z'), now)).toBe('0-7')
    expect(agingBucket(new Date('2026-10-10T12:00:00Z'), now)).toBe('8-15')
    expect(agingBucket(new Date('2026-09-25T12:00:00Z'), now)).toBe('16-30')
    expect(agingBucket(new Date('2026-08-01T12:00:00Z'), now)).toBe('30+')
  })
})

describe('finance permissions helpers', () => {
  it('payroll visible : OWNER toujours ; ADMIN selon setting', () => {
    const canSeePayroll = (role: string, adminsAllowed: boolean) =>
      role === 'OWNER' || (role === 'TENANT_ADMIN' && adminsAllowed)
    expect(canSeePayroll('OWNER', false)).toBe(true)
    expect(canSeePayroll('TENANT_ADMIN', false)).toBe(false)
    expect(canSeePayroll('TENANT_ADMIN', true)).toBe(true)
    expect(canSeePayroll('AGENT', true)).toBe(false)
  })
})
