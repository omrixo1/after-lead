import { addressIssues, type AddressValue } from '@/components/address/address-model'

/** How a blocking reason is fixed from the confirmation card. */
export type ConfirmBlockFix = 'address' | 'preparation' | 'carrier'

export type ConfirmBlockReason = {
  id: 'emptyOrder' | 'governorate' | 'delegation' | 'unsaved' | 'outOfZone' | 'noParcel'
  /** i18n key and its params. */
  key: string
  params?: Record<string, string>
  fix: ConfirmBlockFix | null
}

/**
 * Every reason that keeps « Confirmer » disabled, in the order the agent fixes them (one line each under the button).
 * `parcelFormats` is set only when no ready bag matches and « Confirmer sans colis prêt » is OFF.
 * `outOfZone` names the order's carrier when it does not deliver the chosen gouvernorat.
 */
export function confirmBlockReasons(args: {
  emptyOrder: boolean
  address: AddressValue
  parcelFormats: string | null
  outOfZone?: string | null
  addressUnsaved?: boolean
}): ConfirmBlockReason[] {
  const out: ConfirmBlockReason[] = []
  if (args.emptyOrder) out.push({ id: 'emptyOrder', key: 'confirmationQueue.emptyOrderHint', fix: null })
  const issues = addressIssues(args.address, { requireDelegation: true })
  if (issues.governorate) out.push({ id: 'governorate', key: 'address.missing.governorate', fix: 'address' })
  else if (issues.delegation) out.push({ id: 'delegation', key: 'address.missing.delegation', fix: 'address' })
  if (args.addressUnsaved) out.push({ id: 'unsaved', key: 'address.unsavedConfirm', fix: 'address' })
  else if (!issues.governorate && !issues.delegation && args.outOfZone) {
    out.push({ id: 'outOfZone', key: 'confirmationQueue.block.outOfZone', params: { carrier: args.outOfZone }, fix: 'carrier' })
  }
  if (args.parcelFormats != null) {
    out.push({
      id: 'noParcel',
      key: 'confirmationQueue.block.noParcel',
      params: { formats: args.parcelFormats },
      fix: 'preparation',
    })
  }
  return out
}

export type ConfirmReasonSlotState = {
  orderId: string
  rows: number
}

/**
 * Reserves the blocking-reasons area under « Confirmer » for the lifetime of an order card:
 * while the ready-parcel check is still loading, one thin skeleton row stands in for `noParcel`;
 * once painted, the row count for this order never shrinks so the outcome grid below never shifts.
 */
export function resolveConfirmReasonSlot(
  prev: ConfirmReasonSlotState | null,
  args: {
    orderId: string
    emptyOrder: boolean
    address: AddressValue
    parcelFormats: string | null
    parcelChecking: boolean
    outOfZone?: string | null
    addressUnsaved?: boolean
  },
): {
  reasons: ConfirmBlockReason[]
  showParcelSkeleton: boolean
  reservedRows: number
  spacerRows: number
  nextState: ConfirmReasonSlotState
} {
  const reasons = confirmBlockReasons({
    emptyOrder: args.emptyOrder,
    address: args.address,
    parcelFormats: args.parcelFormats,
    outOfZone: args.outOfZone,
    addressUnsaved: args.addressUnsaved,
  })
  const showParcelSkeleton = args.parcelChecking && !args.emptyOrder && args.parcelFormats == null
  const activeRows = reasons.length + (showParcelSkeleton ? 1 : 0)
  const reservedRows =
    prev && prev.orderId === args.orderId ? Math.max(prev.rows, activeRows) : activeRows
  const spacerRows = reservedRows - activeRows
  const nextState =
    prev && prev.orderId === args.orderId && prev.rows === reservedRows
      ? prev
      : { orderId: args.orderId, rows: reservedRows }
  return { reasons, showParcelSkeleton, reservedRows, spacerRows, nextState }
}
