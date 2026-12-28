import { parseLabelBarcode } from './label-barcode'
import { trackingValidForCarrier } from './carrier-tracking'

/**
 * Intigo bordereaux carry the Intigo NID, not an After Lead `AL…` label code.
 * A scan is accepted only when it is that NID.
 */
export function intigoNidScan(
  carrierKey: string | null | undefined,
  trackingNumber: string | null | undefined,
  scanned: string,
): 'accept' | 'need_nid' | 'other' {
  if (carrierKey !== 'intigo') return 'other'
  const nid = trackingNumber?.trim() ?? ''
  const code = parseLabelBarcode(scanned).code.trim()
  if (nid && trackingValidForCarrier('intigo', nid) && code.toUpperCase() === nid.toUpperCase()) {
    return 'accept'
  }
  return 'need_nid'
}
