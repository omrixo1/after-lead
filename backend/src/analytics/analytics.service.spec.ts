import { OrderStatus } from '@prisma/client'

import { rate, deltaPct } from '../dashboard/dashboard.service'
import { computeSellDelta } from './sell-delta'

/**
 * Fixtures métriques Analytique — alignées sur docs/METRICS.md.
 * Les agrégats SQL sont couverts via sell-delta + définitions de taux.
 */
describe('analytics metric definitions', () => {
  const ORDERS = [
    { status: OrderStatus.DELIVERED, total: 100, deliveryFee: 7, confirmed: true },
    { status: OrderStatus.DELIVERED, total: 80, deliveryFee: 7, confirmed: true },
    { status: OrderStatus.RETURNED, total: 50, deliveryFee: 7, confirmed: true },
    { status: OrderStatus.SHIPPED, total: 40, deliveryFee: null, confirmed: true },
    { status: OrderStatus.CANCELLED, total: 30, deliveryFee: null, confirmed: false },
    { status: OrderStatus.PENDING, total: 20, deliveryFee: null, confirmed: false },
  ]

  it('confirmation = confirmed / treated (docs/METRICS.md)', () => {
    const confirmed = ORDERS.filter((o) => o.confirmed).length
    const treated = ORDERS.filter((o) => o.confirmed || o.status === OrderStatus.CANCELLED).length
    expect(rate(confirmed, treated)).toBe(rate(4, 5))
  })

  it('livraison globale = delivered / confirmed ; retour = returned / shipped', () => {
    const shippedStatuses = new Set<string>([
      OrderStatus.SHIPPED,
      OrderStatus.DELIVERED,
      OrderStatus.RETURNED,
      OrderStatus.PAID,
      OrderStatus.PARTIALLY_DELIVERED,
      OrderStatus.OUT_FOR_DELIVERY,
      OrderStatus.AT_FULFILLMENT,
      OrderStatus.DELIVERY_FAILED,
      OrderStatus.RETURN_IN_TRANSIT,
    ])
    const deliveredStatuses = new Set<string>([
      OrderStatus.DELIVERED,
      OrderStatus.PAID,
      OrderStatus.PARTIALLY_DELIVERED,
    ])
    const confirmed = ORDERS.filter((o) => o.confirmed).length
    const shipped = ORDERS.filter((o) => shippedStatuses.has(o.status)).length
    const delivered = ORDERS.filter((o) => deliveredStatuses.has(o.status)).length
    const returned = ORDERS.filter((o) => o.status === OrderStatus.RETURNED).length
    expect(rate(delivered, confirmed)).toBe(50)
    expect(rate(returned, shipped)).toBe(25)
  })

  it('delta shows null when previous is 0', () => {
    expect(deltaPct(10, 0)).toBeNull()
    expect(deltaPct(12, 10)).toBe(20)
  })

  it('delivery cost averages known fees only', () => {
    const known = ORDERS.filter((o) => o.deliveryFee != null)
    const total = known.reduce((s, o) => s + (o.deliveryFee ?? 0), 0)
    expect(known.length).toBe(3)
    expect(total / known.length).toBe(7)
  })

  it('sell deltas feed agent upsell KPIs', () => {
    const d = computeSellDelta(
      [{ variantId: 'a', quantity: 1, unitPrice: 50 }],
      [
        { variantId: 'a', quantity: 2, unitPrice: 50 },
        { variantId: 'b', quantity: 1, unitPrice: 30 },
      ],
    )
    expect(d.upsellAmount).toBe(50)
    expect(d.crossSellAmount).toBe(30)
  })
})
