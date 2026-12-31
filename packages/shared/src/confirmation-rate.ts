// i18n-ignore-file — confirmation-rate math, no UI copy.

/** Statuses that mean the order was confirmed (Attente stock and every later status). */
export const CONFIRMATION_CONFIRMED_STATUSES: ReadonlySet<string> = new Set([
  'CONFIRMED',
  'AWAITING_STOCK',
  'AWAITING_PARCEL',
  'PACKING',
  'READY_TO_SHIP',
  'AT_FULFILLMENT',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERY_FAILED',
  'DELIVERED',
  'PAID',
  'PARTIALLY_DELIVERED',
  'RETURN_IN_TRANSIT',
  'RETURNED',
  'LOST',
])

/** Final refusal / cancel decisions. Pending, callback and no-answer stay out. */
export const CONFIRMATION_REFUSED_OUTCOMES: ReadonlySet<string> = new Set([
  'cancelled',
  'price_refuse',
  'delivery_refuse',
  'do_not_call',
  'disqualified',
  'out_of_zone',
  'product_unavailable',
])

export const CONFIRMATION_EXCLUDED_OUTCOMES: ReadonlySet<string> = new Set([
  'duplicate',
  'test_order',
  'fake_number',
  'wrong_number',
])

export type ConfirmationRateOrder = {
  status: string
  confirmedAt?: Date | string | null
  tags?: string[] | null
  outcomes?: string[] | null
  isFree?: boolean | null
}

function tagSet(tags: string[] | null | undefined): Set<string> {
  return new Set((tags ?? []).map((t) => t.toLowerCase()))
}

/** Duplicates and tests never enter the confirmation-rate numerator or denominator. */
export function isConfirmationExcluded(order: ConfirmationRateOrder): boolean {
  if (order.isFree) return true
  const tags = tagSet(order.tags)
  if (tags.has('duplicate') || tags.has('test') || tags.has('fake') || tags.has('fake_number')) return true
  return (order.outcomes ?? []).some((o) => CONFIRMATION_EXCLUDED_OUTCOMES.has(o))
}

export function isConfirmationConfirmed(order: ConfirmationRateOrder): boolean {
  if (order.confirmedAt) return true
  return CONFIRMATION_CONFIRMED_STATUSES.has(order.status)
}

/**
 * Agent confirmed the client. Stock may still land in Attente colis / Attente stock,
 * and « livrer plus tard » stays CONFIRMED. POSTPONED is not a confirmation.
 */
export function isCountedAgentConfirmation(args: {
  outcome: string
  nextStatus?: string | null
  confirmStatus?: string | null
}): boolean {
  if (args.outcome !== 'confirmed') return false
  const status = args.nextStatus ?? args.confirmStatus ?? null
  if (status === 'POSTPONED') return false
  if (!status) return true
  return CONFIRMATION_CONFIRMED_STATUSES.has(status)
}

export function isConfirmationRefused(order: ConfirmationRateOrder): boolean {
  if (order.status === 'CANCELLED') return true
  return (order.outcomes ?? []).some((o) => CONFIRMATION_REFUSED_OUTCOMES.has(o))
}

/**
 * Traitées = final confirmation decision: confirmed (incl. Attente stock and later)
 * + cancelled + refused. Pending, À rappeler, Pas de réponse, duplicates and tests are out.
 */
export function isConfirmationTreated(order: ConfirmationRateOrder): boolean {
  if (isConfirmationExcluded(order)) return false
  return isConfirmationConfirmed(order) || isConfirmationRefused(order)
}

export function countConfirmationRate(orders: ConfirmationRateOrder[]): {
  confirmed: number
  treated: number
} {
  let confirmed = 0
  let treated = 0
  for (const order of orders) {
    if (!isConfirmationTreated(order)) continue
    treated += 1
    if (isConfirmationConfirmed(order)) confirmed += 1
  }
  return { confirmed, treated }
}

/** Percent, `decimals` 1 (Accueil / Commandes) or 2 (Analytique). Null when nothing was treated. */
export function confirmationRatePct(
  confirmed: number,
  treated: number,
  decimals: 1 | 2 = 1,
): number | null {
  if (!treated) return null
  const f = decimals === 2 ? 10_000 : 1_000
  return Math.round((confirmed / treated) * f) / (f / 100)
}

/** Agent / supervisor: confirmed decisions ÷ treated decisions (refusals included, retries out). */
export function confirmationRateFromOutcomes(
  outcomes: Iterable<string>,
  decimals: 1 | 2 = 1,
): number | null {
  let confirmed = 0
  let treated = 0
  for (const outcome of outcomes) {
    if (CONFIRMATION_EXCLUDED_OUTCOMES.has(outcome)) continue
    if (outcome === 'confirmed') {
      confirmed += 1
      treated += 1
      continue
    }
    if (CONFIRMATION_REFUSED_OUTCOMES.has(outcome)) treated += 1
  }
  return confirmationRatePct(confirmed, treated, decimals)
}

/** Rate change in percentage points, not a relative %. */
export function rateDeltaPoints(
  current: number | null | undefined,
  previous: number | null | undefined,
): number | null {
  if (current == null || previous == null) return null
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null
  return Math.round((current - previous) * 10) / 10
}
