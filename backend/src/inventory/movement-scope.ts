import { InventoryMovementType } from '@prisma/client'
import { PREPACK_LOCATION_CODE, STAGING_LOCATION_CODE } from './wms-prepack.service'

export {
  BALANCE_AFTER_OPENING_OFFSET_REASON,
  excludeOpeningOffsetMovementsSql,
  excludeOpeningOffsetMovementsWhere,
} from './movement-opening-offset'

const OUT_OF_SCOPE_CODES = new Set([PREPACK_LOCATION_CODE, STAGING_LOCATION_CODE])

export type LocSide = {
  id: string
  code: string
  heldByUserId: string | null
} | null

/** Warehouse-available location: not « Chez préparateur », not COLIS-PRETS / STAGING-OUT. */
export function isWarehouseAvailableLocation(loc: {
  code?: string | null
  heldByUserId?: string | null
} | null | undefined): boolean {
  if (!loc) return false
  if (loc.heldByUserId) return false
  const code = loc.code ?? ''
  if (OUT_OF_SCOPE_CODES.has(code)) return false
  return true
}

/**
 * Delta of « Disponible entrepôt » for one ledger row.
 * MOVE/PICK/PUTAWAY use absolute qty ± by side; RESERVE/RELEASE = 0; else signed qty when no locs.
 */
export function warehouseAvailableScopeDelta(args: {
  type: InventoryMovementType | string
  qty: number
  locationFrom?: LocSide
  locationTo?: LocSide
  handoutId?: string | null
}): number {
  const type = String(args.type)
  if (type === 'RESERVE' || type === 'RELEASE') return 0
  const fromPrep = Boolean(args.locationFrom?.heldByUserId)
  const toPrep = Boolean(args.locationTo?.heldByUserId)
  // Handout out/in is an internal transfer (Entrepôt ↔ Chez préparateur), not Entrée/Sortie.
  if (args.handoutId && (fromPrep || toPrep) && (type === 'MOVE' || type === 'PICK' || type === 'PUTAWAY')) {
    return 0
  }
  const hasLocs = Boolean(args.locationFrom || args.locationTo)
  if (hasLocs) {
    const abs = Math.abs(args.qty)
    let delta = 0
    if (isWarehouseAvailableLocation(args.locationTo)) delta += abs
    if (isWarehouseAvailableLocation(args.locationFrom)) delta -= abs
    return delta
  }
  return args.qty
}

/** UI / filter kinds — clearer than raw InventoryMovementType.MOVE. */
export type MovementDisplayKind =
  | 'RECEIVE_SUPPLIER'
  | 'SHIP_SALE'
  | 'INTERNAL_RELEASE'
  | 'RETURN_CUSTOMER'
  | 'INTERNAL_RETURN'
  | 'HANDOUT_OUT'
  | 'HANDOUT_RETURN'
  | 'PREPACK'
  | 'ADJUST'
  | 'DAMAGE_LOSS'
  | 'INTERNAL_TRANSFER'
  | 'ORDER_RESERVATION'
  | 'ORDER_RELEASE'
  | 'OTHER'

export function classifyMovementDisplayKind(args: {
  type: InventoryMovementType | string
  handoutId?: string | null
  locationFrom?: LocSide
  locationTo?: LocSide
  scopeQty: number
}): MovementDisplayKind {
  const type = String(args.type)
  if (type === 'RESERVE') return 'ORDER_RESERVATION'
  if (type === 'RELEASE') return 'ORDER_RELEASE'
  if (type === 'RECEIVE') return 'RECEIVE_SUPPLIER'
  if (type === 'SHIP') return 'SHIP_SALE'
  if (type === 'INTERNAL_RELEASE') return 'INTERNAL_RELEASE'
  if (type === 'RETURN_IN') return 'RETURN_CUSTOMER'
  if (type === 'INTERNAL_RETURN') return 'INTERNAL_RETURN'
  if (type === 'DAMAGED') return 'DAMAGE_LOSS'

  const from = args.locationFrom
  const to = args.locationTo
  const fromPrep = Boolean(from?.heldByUserId)
  const toPrep = Boolean(to?.heldByUserId)

  // Perte de dotation is booked as ADJUST from « Chez … » (warehouse available already left at handout).
  if (type === 'ADJUST') {
    if (args.handoutId && fromPrep && !to) return 'DAMAGE_LOSS'
    return 'ADJUST'
  }
  const fromPrepack = Boolean(from && OUT_OF_SCOPE_CODES.has(from.code))
  const toPrepack = Boolean(to && OUT_OF_SCOPE_CODES.has(to.code))

  if (type === 'MOVE' || type === 'PUTAWAY' || type === 'PICK' || type === 'TRANSFER' || type === 'TRANSFER_IN' || type === 'TRANSFER_OUT') {
    if (args.handoutId && toPrep && !fromPrep) return 'INTERNAL_TRANSFER'
    if (args.handoutId && fromPrep && !toPrep && !toPrepack) return 'INTERNAL_TRANSFER'
    if (toPrepack || fromPrepack) return 'PREPACK'
    if (fromPrep && toPrep) return 'INTERNAL_TRANSFER'
    if (args.scopeQty === 0 && (from || to)) return 'INTERNAL_TRANSFER'
    if (args.handoutId && fromPrep) return 'INTERNAL_TRANSFER'
    if (args.handoutId) return 'INTERNAL_TRANSFER'
  }

  return 'OTHER'
}

export const MOVEMENT_DISPLAY_KINDS: MovementDisplayKind[] = [
  'RECEIVE_SUPPLIER',
  'SHIP_SALE',
  'INTERNAL_RELEASE',
  'RETURN_CUSTOMER',
  'INTERNAL_RETURN',
  'HANDOUT_OUT',
  'HANDOUT_RETURN',
  'PREPACK',
  'ADJUST',
  'DAMAGE_LOSS',
  'INTERNAL_TRANSFER',
  'ORDER_RESERVATION',
  'ORDER_RELEASE',
  'OTHER',
]
