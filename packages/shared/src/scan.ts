/** Entités résolvables par le scan unifié /v1/scan/resolve. */
export const SCAN_ENTITY_TYPES = [
  'order',
  'lot',
  'manifest',
  'location',
  'product',
  'variant',
  'bordereau',
  'not_found',
  'forbidden',
  'cancelled',
  'revoked',
] as const

export type ScanEntityType = (typeof SCAN_ENTITY_TYPES)[number]

export const SCAN_ACTIONS = [
  'open',
  'pack',
  'pick',
  'putaway',
  'move',
  'attach_lot',
  'pickup_scan',
  'return_receive',
  'count',
  'view_lot',
  'add_to_manifest',
] as const

export type ScanAction = (typeof SCAN_ACTIONS)[number]

export type ScanResolveDto = {
  entityType: ScanEntityType
  id?: string
  label?: string
  status?: string
  allowedActions: ScanAction[]
  message?: string
  /** Indices pour UI (refs, SKU, etc.). */
  meta?: Record<string, string | number | boolean | null>
}
