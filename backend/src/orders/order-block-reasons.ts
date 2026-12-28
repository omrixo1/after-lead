import { isShelfReleaseJson } from '../inventory/shelf-release'

export type OrderBlockReason = 'no_template' | 'carrier'

export type ParcelWaitLine = {
  templateId?: string | null
  name?: string
  qty?: number
  reason?: string | null
  variantId?: string | null
}

const MISSING_TEMPLATE_MARKERS = [
  'Aucun sac prêt défini pour ce produit',
  'No ready bag defined for this product',
  'لا يوجد كيس جاهز محدد لهذا المنتج',
  'Format de colis introuvable',
]

export function parcelWaitLines(value: unknown): ParcelWaitLine[] {
  if (!Array.isArray(value)) return []
  return value.filter((row): row is ParcelWaitLine => Boolean(row) && typeof row === 'object')
}

export function missingTemplateVariantId(parcelWaitJson: unknown): string | null {
  for (const line of parcelWaitLines(parcelWaitJson)) {
    if (line.reason === 'NO_TEMPLATE' && line.variantId) return line.variantId
  }
  return null
}

export function isMissingTemplateError(error: string | null | undefined): boolean {
  const text = (error ?? '').trim()
  if (!text) return false
  return MISSING_TEMPLATE_MARKERS.some((marker) => text.includes(marker))
}

/** Remaining Bloquées reasons for an unreleased confirmed / awaiting order. */
export function orderBlockReasons(row: {
  releasedToWarehouseAt?: Date | string | null
  shipmentLastError?: string | null
  parcelWaitJson?: unknown
}): OrderBlockReason[] {
  if (row.releasedToWarehouseAt) return []
  if (isShelfReleaseJson(row.parcelWaitJson) && !row.shipmentLastError) return []
  const reasons: OrderBlockReason[] = []
  const wait = parcelWaitLines(row.parcelWaitJson)
  if (wait.some((line) => line.reason === 'NO_TEMPLATE') || isMissingTemplateError(row.shipmentLastError)) {
    reasons.push('no_template')
  }
  if (row.shipmentLastError && !isMissingTemplateError(row.shipmentLastError)) {
    reasons.push('carrier')
  }
  return reasons
}

export const RELEASE_BLOCKED_STATUSES = ['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL'] as const

/** SQL fragment: unreleased + (carrier error or missing pack template). Alias `o`. */
export const RELEASE_BLOCKED_SQL = `
  o."releasedToWarehouseAt" IS NULL
  AND o.status IN ('CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL')
  AND (
    o."shipmentLastError" IS NOT NULL
    OR (
      jsonb_typeof(o."parcelWaitJson") = 'array'
      AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(o."parcelWaitJson") w
        WHERE w->>'reason' = 'NO_TEMPLATE'
      )
    )
  )
`
