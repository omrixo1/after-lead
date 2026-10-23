/** Logique pure des coûts d’expédition (grille + sources) — testable sans Prisma. */

export const DEFAULT_BASE_DELIVERY_FEE = 7
export const DEFAULT_RELANCE_FREE_COUNT = 2
export const DEFAULT_DISCREPANCY_THRESHOLD_TND = 1

export type CostSource = 'ESTIMATE' | 'API' | 'MANUAL'

export type TariffZoneInput = {
  governorate: string
  delegation?: string | null
  deliveryFee: number
}

export type TariffVersionInput = {
  id: string
  validFrom: Date
  baseDeliveryFee: number
  returnFeeSameAsDelivery: boolean
  returnFee: number | null
  relanceFreeCount: number
  relanceFee: number
  zones: TariffZoneInput[]
}

export type CostEstimate = {
  deliveryFee: number
  returnFee: number
  relanceFreeCount: number
  relanceFee: number
  tariffVersionId: string
  matchedZone: 'delegation' | 'governorate' | 'base'
}

function norm(s: string | null | undefined): string {
  return (s ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

/** Choisit la version avec validFrom ≤ at la plus récente. */
export function pickVersionAt(versions: TariffVersionInput[], at: Date): TariffVersionInput | null {
  const eligible = versions
    .filter((v) => v.validFrom.getTime() <= at.getTime())
    .sort((a, b) => b.validFrom.getTime() - a.validFrom.getTime())
  return eligible[0] ?? null
}

/** Résout le frais de livraison : délégation → gouvernorat → base. */
export function resolveDeliveryFee(
  version: TariffVersionInput,
  governorate: string | null | undefined,
  delegation?: string | null,
): { fee: number; matched: CostEstimate['matchedZone'] } {
  const gov = norm(governorate)
  const del = norm(delegation)
  if (gov && del) {
    const hit = version.zones.find(
      (z) => norm(z.governorate) === gov && z.delegation != null && norm(z.delegation) === del,
    )
    if (hit) return { fee: hit.deliveryFee, matched: 'delegation' }
  }
  if (gov) {
    const hit = version.zones.find(
      (z) => norm(z.governorate) === gov && (z.delegation == null || z.delegation === ''),
    )
    if (hit) return { fee: hit.deliveryFee, matched: 'governorate' }
  }
  return { fee: version.baseDeliveryFee, matched: 'base' }
}

export function estimateFromVersion(
  version: TariffVersionInput,
  governorate: string | null | undefined,
  delegation?: string | null,
): CostEstimate {
  const { fee, matched } = resolveDeliveryFee(version, governorate, delegation)
  const returnFee = version.returnFeeSameAsDelivery
    ? fee
    : version.returnFee != null
      ? version.returnFee
      : fee
  return {
    deliveryFee: round3(fee),
    returnFee: round3(returnFee),
    relanceFreeCount: version.relanceFreeCount,
    relanceFee: round3(version.relanceFee),
    tariffVersionId: version.id,
    matchedZone: matched,
  }
}

/** Frais de la N-ième relance (1-based count après acceptation). */
export function relanceChargeForAttempt(
  attemptNumber: number,
  freeCount: number,
  feePerRelance: number,
): number {
  if (attemptNumber <= freeCount) return 0
  return round3(Math.max(0, feePerRelance))
}

export function sumShippingTotal(parts: {
  deliveryFee?: number | null
  returnFee?: number | null
  relanceFees?: number | null
  otherFees?: number | null
}): number {
  return round3(
    (parts.deliveryFee ?? 0) +
      (parts.returnFee ?? 0) +
      (parts.relanceFees ?? 0) +
      (parts.otherFees ?? 0),
  )
}

/** true si |api − estimate| > threshold (TND). */
export function hasCostDiscrepancy(
  estimate: number | null | undefined,
  actual: number | null | undefined,
  thresholdTnd: number,
): { flag: boolean; amount: number | null } {
  if (estimate == null || actual == null) return { flag: false, amount: null }
  if (!Number.isFinite(estimate) || !Number.isFinite(actual)) return { flag: false, amount: null }
  const amount = round3(Math.abs(actual - estimate))
  return { flag: amount > thresholdTnd, amount }
}

/** Prefer API/MANUAL actual over ESTIMATE for analytics. */
export function effectiveCost(
  fee: number | null | undefined,
  source: CostSource | null | undefined,
): { value: number | null; estimated: boolean } {
  if (fee == null || !Number.isFinite(fee)) return { value: null, estimated: false }
  return { value: fee, estimated: source === 'ESTIMATE' || source == null }
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}
