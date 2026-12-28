import { CARRIER_NONE } from '../common/feature-flags'
import { MOCK_CARRIER_KEY } from './carrier-guard'

/** Keep in sync with CarrierAccountsService.INTERNAL_CARRIER_KEY — local copy avoids a cycle. */
const INTERNAL_CARRIER_KEY = 'internal'

/**
 * After Lead provisional tracking (`AL20261209…`). Issued by generateAfterLeadTracking for
 * « Sans transporteur » / « Mes propres livreurs » (and the sandbox « test » carrier’s label-first
 * flow). Never a valid Intigo/Shipper NID.
 */
export function isAfterLeadTracking(tracking: string | null | undefined): boolean {
  const t = tracking?.trim()
  if (!t) return false
  return /^AL/i.test(t)
}

/** Real API carriers that must hold a carrier-issued reference (not an After Lead AL number). */
export function isApiCarrierKey(carrierKey: string | null | undefined): boolean {
  if (!carrierKey) return false
  if (carrierKey === CARRIER_NONE || carrierKey === 'none') return false
  if (carrierKey === INTERNAL_CARRIER_KEY) return false
  // Sandbox « test » carrier uses provisional AL labels before send — not an API NID gate.
  if (carrierKey === MOCK_CARRIER_KEY) return false
  return true
}

function timeOf(value: Date | string | null | undefined): number | null {
  if (value == null || value === '') return null
  const t = value instanceof Date ? value.getTime() : Date.parse(value)
  return Number.isFinite(t) ? t : null
}

/**
 * An Intigo order that once got an After Lead label (AL tracking, a print before the Intigo parcel
 * existed, or a print with no Intigo NID). The packer must use the Intigo bordereau instead.
 */
export function afterLeadLabelPrintedOnIntigo(args: {
  carrierKey?: string | null
  trackingNumber?: string | null
  labelPrintedAt?: Date | string | null
  shipmentSyncedAt?: Date | string | null
}): boolean {
  if (args.carrierKey !== 'intigo') return false
  if (isAfterLeadTracking(args.trackingNumber)) return true
  const printed = timeOf(args.labelPrintedAt)
  if (printed == null) return false
  if (!trackingValidForCarrier('intigo', args.trackingNumber)) return true
  const synced = timeOf(args.shipmentSyncedAt)
  return synced != null && printed < synced
}

/** True when this tracking is acceptable for the given carrier key. */
export function trackingValidForCarrier(
  carrierKey: string | null | undefined,
  tracking: string | null | undefined,
): boolean {
  const t = tracking?.trim()
  if (!t) return false
  // Sans transporteur / livreurs internes / sandbox test: AL… or post-send TST… / own refs OK.
  if (!isApiCarrierKey(carrierKey)) return true
  // API carriers (Intigo, Shipper…) must hold a carrier-issued NID — never AL….
  return !isAfterLeadTracking(t)
}

export type CarrierCredentialsStatus = 'ok' | 'refused' | 'untested'

export function readCredentialsStatus(settingsJson: unknown): {
  status: CarrierCredentialsStatus
  checkedAt: string | null
  lastError: string | null
} {
  const s = (settingsJson && typeof settingsJson === 'object' ? settingsJson : {}) as Record<string, unknown>
  const raw = typeof s.credentialsStatus === 'string' ? s.credentialsStatus : 'untested'
  const status: CarrierCredentialsStatus =
    raw === 'ok' || raw === 'refused' || raw === 'untested' ? raw : 'untested'
  return {
    status,
    checkedAt: typeof s.credentialsCheckedAt === 'string' ? s.credentialsCheckedAt : null,
    lastError: typeof s.credentialsLastError === 'string' ? s.credentialsLastError : null,
  }
}

export function withCredentialsStatus(
  settingsJson: unknown,
  patch: { status: CarrierCredentialsStatus; error?: string | null },
): Record<string, unknown> {
  const base = (settingsJson && typeof settingsJson === 'object' ? { ...(settingsJson as object) } : {}) as Record<
    string,
    unknown
  >
  base.credentialsStatus = patch.status
  base.credentialsCheckedAt = new Date().toISOString()
  if (patch.error != null) base.credentialsLastError = patch.error.slice(0, 300)
  else if (patch.status === 'ok') delete base.credentialsLastError
  return base
}

/** Intigo wallet / create 402 — Expédition banner until a create succeeds again. */
export function readBalanceInsufficient(settingsJson: unknown): {
  insufficient: boolean
  lastError: string | null
} {
  const s = (settingsJson && typeof settingsJson === 'object' ? settingsJson : {}) as Record<string, unknown>
  return {
    insufficient: s.intigoBalanceInsufficient === true,
    lastError: typeof s.intigoBalanceLastError === 'string' ? s.intigoBalanceLastError : null,
  }
}

export function withBalanceInsufficient(
  settingsJson: unknown,
  patch: { insufficient: boolean; error?: string | null },
): Record<string, unknown> {
  const base = (settingsJson && typeof settingsJson === 'object' ? { ...(settingsJson as object) } : {}) as Record<
    string,
    unknown
  >
  if (patch.insufficient) {
    base.intigoBalanceInsufficient = true
    if (patch.error != null) base.intigoBalanceLastError = patch.error.slice(0, 300)
  } else {
    delete base.intigoBalanceInsufficient
    delete base.intigoBalanceLastError
  }
  return base
}
