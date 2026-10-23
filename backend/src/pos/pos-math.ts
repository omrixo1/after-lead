/** Calculs panier POS (remise montant ou %). */

export type PosDiscountKind = 'amount' | 'percent'

export function computePosDiscount(
  subtotal: number,
  kind: PosDiscountKind | null | undefined,
  value: number | null | undefined,
): { discountAmount: number; total: number } {
  const safeSub = Math.max(0, roundMoney(subtotal))
  if (!kind || value == null || !Number.isFinite(value) || value <= 0) {
    return { discountAmount: 0, total: safeSub }
  }
  let discountAmount = 0
  if (kind === 'percent') {
    const pct = Math.min(100, Math.max(0, value))
    discountAmount = roundMoney((safeSub * pct) / 100)
  } else {
    discountAmount = roundMoney(Math.min(safeSub, Math.max(0, value)))
  }
  return { discountAmount, total: roundMoney(Math.max(0, safeSub - discountAmount)) }
}

export function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000
}

export function computeChangeDue(total: number, cashReceived: number | null | undefined): number {
  if (cashReceived == null || !Number.isFinite(cashReceived)) return 0
  return roundMoney(Math.max(0, cashReceived - total))
}
