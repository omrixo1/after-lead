import { OrderStatus } from '@prisma/client'

import { ORDER_STATUS_LABEL_FR } from '../apps/core/order-status'

/** Shipment timeline entry; `kind` + params let clients translate, `label`/`detail` stay as FR fallback. */
export type ShipmentTimelineEvent = {
  at: string
  kind: 'label_printed' | 'manifest' | 'synced' | 'carrier_status' | 'status' | 'carrier_event'
  label: string
  detail?: string | null
  /** Stored reason code of a `status` entry (`STORED_REASONS`), with its params. */
  reasonCode?: string | null
  reasonParams?: unknown
  status?: string
  code?: string
  count?: number
  tracking?: string
}

export function buildShipmentTimeline(
  detail: {
    labelPrintedAt?: string | null
    printCount?: number
    shipmentSyncedAt?: string | null
    trackingNumber?: string | null
    carrierStatusRaw?: string | null
    carrierUpdatedAt?: string | null
    statusHistory?: Array<{
      toStatus: string
      createdAt: string
      reason?: string | null
      reasonCode?: string | null
      reasonParams?: unknown
    }>
  },
  manifest: { code: string; scannedAt: string; status: string } | null,
) {
  const events: ShipmentTimelineEvent[] = []
  if (detail.labelPrintedAt) {
    events.push({
      at: detail.labelPrintedAt,
      kind: 'label_printed',
      count: detail.printCount || undefined,
      label: 'Étiquette imprimée',
      detail: detail.printCount ? `${detail.printCount} impression(s)` : null,
    })
  }
  if (manifest) {
    events.push({
      at: manifest.scannedAt,
      kind: 'manifest',
      code: manifest.code,
      status: manifest.status,
      label: `Ajoutée au manifeste #${manifest.code}`,
      detail: manifest.status,
    })
  }
  if (detail.shipmentSyncedAt) {
    events.push({
      at: detail.shipmentSyncedAt,
      kind: 'synced',
      tracking: detail.trackingNumber || undefined,
      label: 'Expédition synchronisée',
      detail: detail.trackingNumber ? `Tracking ${detail.trackingNumber}` : null,
    })
  }
  if (detail.carrierStatusRaw && detail.carrierUpdatedAt) {
    events.push({
      at: detail.carrierUpdatedAt,
      kind: 'carrier_status',
      label: 'Statut transporteur',
      detail: detail.carrierStatusRaw,
    })
  }
  for (const h of detail.statusHistory ?? []) {
    if (
      h.toStatus === OrderStatus.SHIPPED ||
      h.toStatus === OrderStatus.OUT_FOR_DELIVERY ||
      h.toStatus === OrderStatus.DELIVERED ||
      h.toStatus === OrderStatus.RETURN_IN_TRANSIT ||
      h.toStatus === OrderStatus.RETURNED ||
      h.toStatus === OrderStatus.DELIVERY_FAILED
    ) {
      events.push({
        at: h.createdAt,
        kind: 'status',
        status: h.toStatus,
        label: ORDER_STATUS_LABEL_FR[h.toStatus as OrderStatus] ?? h.toStatus,
        detail: h.reason,
        reasonCode: h.reasonCode ?? null,
        reasonParams: h.reasonParams ?? null,
      })
    }
  }
  events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  return events
}
