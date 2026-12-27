/**
 * Partner V3.5 POST /v3/parcels/{nid}/cancel — outcome depends on the current Intigo status.
 *
 * 1000–1008 pickup → 1100 (free, not collected)
 * 2xxx warehouse → 6000 (return; return fees possible)
 * 3xxx transfer → marked for return, status unchanged until unload
 * 1100 / 9000–9004 / 4000–4999 / 5000–5999 / 6000+ → not cancellable
 */
export type IntigoCancelKind = 'pickup' | 'warehouse' | 'transit' | 'blocked'

export type IntigoCancelBlockReason = 'route' | 'delivered' | 'returning' | 'cancelled' | 'unknown'

export type IntigoCancelPolicy = {
  kind: IntigoCancelKind
  cancellable: boolean
  blockReason: IntigoCancelBlockReason | null
}

export function parseIntigoStatusCode(raw: string | number | null | undefined): number | null {
  if (raw == null || raw === '') return null
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim())
  return Number.isFinite(n) ? n : null
}

export function classifyIntigoCancel(code: number | null | undefined): IntigoCancelPolicy {
  if (code == null || !Number.isFinite(code)) {
    return { kind: 'blocked', cancellable: false, blockReason: 'unknown' }
  }
  if (code >= 1000 && code <= 1008) {
    return { kind: 'pickup', cancellable: true, blockReason: null }
  }
  if (code >= 2000 && code <= 2999) {
    return { kind: 'warehouse', cancellable: true, blockReason: null }
  }
  if (code >= 3000 && code <= 3999) {
    return { kind: 'transit', cancellable: true, blockReason: null }
  }
  if (code === 1100 || (code >= 1101 && code <= 1102) || (code >= 9000 && code <= 9004)) {
    return { kind: 'blocked', cancellable: false, blockReason: 'cancelled' }
  }
  if (code >= 4000 && code <= 4999) {
    return { kind: 'blocked', cancellable: false, blockReason: 'route' }
  }
  if (code >= 5000 && code <= 5999) {
    return { kind: 'blocked', cancellable: false, blockReason: 'delivered' }
  }
  if (code >= 6000) {
    return { kind: 'blocked', cancellable: false, blockReason: 'returning' }
  }
  return { kind: 'blocked', cancellable: false, blockReason: 'unknown' }
}

/** Order status After Lead should land on after a successful Intigo cancel. */
export function intigoCancelOrderTarget(
  kind: IntigoCancelKind,
  currentStatus: string,
): 'CANCELLED' | 'RETURN_IN_TRANSIT' | 'KEEP' {
  if (kind === 'pickup') return 'CANCELLED'
  if (kind === 'warehouse') return 'RETURN_IN_TRANSIT'
  if (kind === 'transit') return 'KEEP'
  return currentStatus === 'CANCELLED' ? 'CANCELLED' : 'KEEP'
}
