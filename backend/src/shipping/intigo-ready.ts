import { afterLeadLabelPrintedOnIntigo, isAfterLeadTracking, trackingValidForCarrier } from './carrier-tracking'
import { isLabelStale } from './label-barcode'

/** Real Intigo NID stored on the order (never an After Lead AL… number). */
export function hasIntigoNid(tracking: string | null | undefined): boolean {
  const t = tracking?.trim() ?? ''
  return Boolean(t) && trackingValidForCarrier('intigo', t) && !isAfterLeadTracking(t)
}

/**
 * The signed Intigo bordereau is on the parcel: a real NID exists and the label was printed
 * after that NID was stored. An older After Lead print does not count.
 */
export function intigoBordereauIsCurrent(order: {
  carrierKey?: string | null
  trackingNumber?: string | null
  labelPrintedAt?: Date | string | null
  shipmentSyncedAt?: Date | string | null
  labelVersion?: number
  labelPrintedVersion?: number | null
}): boolean {
  if ((order.carrierKey ?? 'intigo') !== 'intigo' && order.carrierKey) return true
  if (!hasIntigoNid(order.trackingNumber)) return false
  if (!order.labelPrintedAt) return false
  if (
    order.labelVersion != null &&
    isLabelStale({
      labelPrintedAt: order.labelPrintedAt instanceof Date ? order.labelPrintedAt : new Date(order.labelPrintedAt),
      labelVersion: order.labelVersion,
      labelPrintedVersion: order.labelPrintedVersion ?? null,
    })
  ) {
    return false
  }
  return !afterLeadLabelPrintedOnIntigo({
    carrierKey: 'intigo',
    trackingNumber: order.trackingNumber,
    labelPrintedAt: order.labelPrintedAt,
    shipmentSyncedAt: order.shipmentSyncedAt,
  })
}
