/**
 * Formules canoniques Analytique → Confirmations (et Accueil).
 * Source : docs/METRICS.md § Confirmations.
 */
import { confirmationRatePct } from '@afterlead/shared'

export type ConfirmationsCounts = {
  prospects: number
  inProgress: number
  cancelled: number
  confirmed: number
  shipped: number
  outForDelivery: number
  failedOrReturned: number
  delivered: number
  /** Clôturés = confirmées + annulées + injoignables + autres (hors en cours). */
  closed: number
  returned: number
}

export type ConfirmationsRates = {
  confirmationGlobal: number | null
  confirmationAbsolute: number | null
  deliveryGlobal: number | null
  deliveryAbsolute: number | null
  conversionGlobal: number | null
}

/** Arrondi à 0,01 près (deux décimales), null si dénominateur 0. */
export function ratePct(num: number, den: number): number | null {
  if (den <= 0) return null
  return Math.round((num / den) * 10_000) / 100
}

export function computeConfirmationsRates(c: ConfirmationsCounts): ConfirmationsRates {
  return {
    // Same headline as Accueil / Commandes: confirmées ÷ traitées (confirmées + annulées).
    confirmationGlobal: confirmationRatePct(c.confirmed, c.confirmed + c.cancelled, 2),
    confirmationAbsolute: ratePct(c.confirmed, c.closed),
    deliveryGlobal: ratePct(c.delivered, c.confirmed),
    deliveryAbsolute: ratePct(c.delivered, c.delivered + c.returned),
    conversionGlobal: ratePct(c.delivered, c.prospects),
  }
}

export type UpsellCounts = {
  offersProposed: number
  upsellsDone: number
  avgConfirmedTotal: number | null
  avgOriginalTotal: number | null
  upsellRevenueDelivered: number
  deliveredCa: number
  upsoldShipped: number
  upsoldDelivered: number
  pointsOrCommissionsPaid: number
}

export type UpsellMetrics = {
  offersProposed: number
  upsellsDone: number
  upsellRate: number | null
  basketLift: number | null
  upsellRevenue: number
  contributionToCa: number | null
  upsellDeliveryRate: number | null
  upsellRoi: number | null
}

export function computeUpsellMetrics(u: UpsellCounts): UpsellMetrics {
  // ((PM upsell − PM normal) ÷ PM normal) as %
  const basketLift =
    u.avgConfirmedTotal != null &&
    u.avgOriginalTotal != null &&
    u.avgOriginalTotal > 0
      ? ratePct(u.avgConfirmedTotal - u.avgOriginalTotal, u.avgOriginalTotal)
      : null
  // Multiplier (revenu ÷ points) — > 1 = rentable. Not a %.
  const upsellRoi =
    u.pointsOrCommissionsPaid > 0
      ? Math.round((u.upsellRevenueDelivered / u.pointsOrCommissionsPaid) * 100) / 100
      : null
  return {
    offersProposed: u.offersProposed,
    upsellsDone: u.upsellsDone,
    upsellRate: ratePct(u.upsellsDone, u.offersProposed),
    basketLift,
    upsellRevenue: u.upsellRevenueDelivered,
    contributionToCa: ratePct(u.upsellRevenueDelivered, u.deliveredCa),
    upsellDeliveryRate: ratePct(u.upsoldDelivered, u.upsoldShipped),
    upsellRoi,
  }
}

/** Fixture documentée : 70 / 35 / 12 / 21 → taux exacts. */
export const CONFIRMATIONS_FIXTURE_COUNTS: ConfirmationsCounts = {
  prospects: 70,
  inProgress: 14,
  cancelled: 21,
  confirmed: 35,
  shipped: 33,
  outForDelivery: 0,
  failedOrReturned: 21,
  delivered: 12,
  closed: 70 - 14, // 56 = confirmed+cancelled+unreachable+autres (fixture: all non-in-progress)
  returned: 21,
}

export const CONFIRMATIONS_FIXTURE_RATES: ConfirmationsRates = {
  confirmationGlobal: confirmationRatePct(35, 35 + 21, 2),
  confirmationAbsolute: ratePct(35, 56),
  deliveryGlobal: ratePct(12, 35),
  deliveryAbsolute: ratePct(12, 12 + 21),
  conversionGlobal: ratePct(12, 70),
}

/** Statuts « livrée ». */
export const DELIVERED_STATUSES = new Set([
  'DELIVERED',
  'PAID',
  'PARTIALLY_DELIVERED',
])

/** Remise au transporteur (expédiée ou au-delà). */
export const SHIPPED_STATUSES = new Set([
  'AT_FULFILLMENT',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERY_FAILED',
  'DELIVERED',
  'PAID',
  'PARTIALLY_DELIVERED',
  'RETURN_IN_TRANSIT',
  'RETURNED',
])

export const IN_PROGRESS_STATUSES = new Set([
  'PENDING',
  'AWAITING_STOCK',
  'POSTPONED',
  'UNREACHABLE',
])

export const FAILED_OR_RETURNED_STATUSES = new Set([
  'DELIVERY_FAILED',
  'RETURN_IN_TRANSIT',
  'RETURNED',
])

export function isConfirmedStatus(status: string, confirmedAt: Date | null): boolean {
  if (confirmedAt) return true
  return ![
    'PENDING',
    'AWAITING_STOCK',
    'POSTPONED',
    'UNREACHABLE',
    'CANCELLED',
  ].includes(status)
}

export function isDuplicateOrFake(args: {
  tags: string[]
  outcomes?: string[]
}): boolean {
  const tags = new Set(args.tags.map((t) => t.toLowerCase()))
  if (tags.has('duplicate') || tags.has('fake') || tags.has('fake_number')) return true
  const outs = args.outcomes ?? []
  return outs.some((o) =>
    ['duplicate', 'fake_number', 'wrong_number', 'test_order'].includes(o),
  )
}

/**
 * Durée en ms uniquement sur les plages horaires ouvrées (lun–dim, start–end).
 * Approximation : itère heure par heure (suffisant pour des délais < 30 j).
 */
export function workingMsBetween(
  from: Date,
  to: Date,
  opts: { workdayStart: string; workdayEnd: string; timezone?: string },
): number {
  if (to <= from) return 0
  const start = parseHm(opts.workdayStart || '09:00')
  const end = parseHm(opts.workdayEnd || '18:00')
  const startMins = start.h * 60 + start.m
  const endMins = end.h * 60 + end.m
  if (endMins <= startMins) {
    return Math.max(0, to.getTime() - from.getTime())
  }
  let total = 0
  const cursor = new Date(from)
  // Pas de 15 min pour rester performant
  const stepMs = 15 * 60_000
  while (cursor < to) {
    const next = new Date(Math.min(cursor.getTime() + stepMs, to.getTime()))
    const mid = new Date((cursor.getTime() + next.getTime()) / 2)
    const parts = zonedHm(mid, opts.timezone || 'Africa/Tunis')
    const mins = parts.h * 60 + parts.m
    if (mins >= startMins && mins < endMins) {
      total += next.getTime() - cursor.getTime()
    }
    cursor.setTime(next.getTime())
  }
  return total
}

function parseHm(hm: string): { h: number; m: number } {
  const [h, m] = hm.split(':').map((x) => Number(x))
  return { h: Number.isFinite(h) ? h : 9, m: Number.isFinite(m) ? m : 0 }
}

function zonedHm(date: Date, timeZone: string): { h: number; m: number } {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]))
  return {
    h: Number(parts.hour === '24' ? '0' : parts.hour),
    m: Number(parts.minute),
  }
}

export type SpeedBucketId = 'lt15m' | 'lt60m' | 'lt3h' | 'gte3h'

export function speedBucket(workingMs: number): SpeedBucketId {
  const m = workingMs / 60_000
  if (m < 15) return 'lt15m'
  if (m < 60) return 'lt60m'
  if (m < 180) return 'lt3h'
  return 'gte3h'
}
