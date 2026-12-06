import type { StockPreviewResult } from '@/lib/inventory-api'

/**
 * Parcel mode (« Colis prêts uniquement ») on the confirmation card: is a ready bag available for the order's
 * product × quantity format? Read from the stock preview the card already loads.
 */
export type ParcelConfirmState = {
  /** Every product line has a ready bag in the right format. */
  ready: boolean
  /** Formats with no ready bag, e.g. « x2 » or « x1, x3 » (units of the product, one entry per missing line). */
  formats: string
  /** « Confirmer sans colis prêt » is OFF and a bag is missing: « Confirmer » must stay disabled. */
  blocked: boolean
}

/** `null` outside parcel mode, or while the preview is not loaded (the server enforces the rule anyway). */
export function parcelConfirmState(preview: StockPreviewResult | null | undefined): ParcelConfirmState | null {
  if (!preview || preview.reservationMode !== 'PARCEL_ONLY') return null
  // An unlinked / custom line is another problem (address-like block elsewhere): only mapped lines lack a bag.
  const missing = preview.lines.filter((l) => l.mappingStatus === 'MAPPED' && l.tone === 'red')
  const formats = [...new Set(missing.map((l) => `x${Math.max(1, Math.trunc(l.units ?? l.need ?? 1))}`))].join(', ')
  const ready = missing.length === 0
  return { ready, formats, blocked: !ready && preview.allowConfirmWithoutParcel !== true }
}

/**
 * « Confirmer » waits (disabled skeleton) while the card's ready-parcel check is not in: the preview was computed for
 * another order / other lines, and the workspace is (or may be, before any preview) strict parcel mode.
 */
export function parcelCheckPending(args: {
  hasLines: boolean
  previewFor: string | null
  currentKey: string | null
  strictParcel: boolean | null
}): boolean {
  return args.hasLines && args.previewFor !== args.currentKey && args.strictParcel !== false
}
