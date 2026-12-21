import type { NormalizedOrder } from './normalized-order'

/** Stored on AppConnection.settings so we can ship without a prod migration. */
export const LAST_RECONCILE_MISSED_COUNT_KEY = 'lastReconcileMissedCount'
export const WEBHOOK_DELIVERY_FAILED_KEY = 'webhookDeliveryFailed'

function settingsRecord(settings: unknown): Record<string, unknown> {
  return settings && typeof settings === 'object' && !Array.isArray(settings)
    ? (settings as Record<string, unknown>)
    : {}
}

export function readMissedByWebhook(settings: unknown): number {
  const raw = settingsRecord(settings)[LAST_RECONCILE_MISSED_COUNT_KEY]
  const n = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

export function readWebhookDeliveryFailed(settings: unknown): boolean {
  return settingsRecord(settings)[WEBHOOK_DELIVERY_FAILED_KEY] === true
}

/** Merchant `sync_late`: last reconcile caught missed orders, or the channel reported delivery failures. */
export function isConnectionSyncLate(row: { status: string; settings?: unknown }): boolean {
  if (row.status !== 'CONNECTED') return false
  return readMissedByWebhook(row.settings) > 0 || readWebhookDeliveryFailed(row.settings)
}

export function channelUpdatedAtMs(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const value = o.updated_at ?? o.date_modified_gmt ?? o.date_modified ?? o.updatedAt
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const ms = typeof value === 'number' ? value : Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

/**
 * True when reconcile applied a create/update that webhooks had not already stored.
 * Compare channel `updated_at` *before* upsert: ingest often rewrites PENDING rows even when nothing changed.
 */
export function wasMissedByWebhook(
  existing: { raw?: unknown; cancelled?: boolean | null } | null,
  incoming: NormalizedOrder,
): boolean {
  if (!existing) return true
  const storedAt = channelUpdatedAtMs(existing.raw)
  const incomingAt = channelUpdatedAtMs(incoming.raw)
  if (storedAt != null && incomingAt != null) return incomingAt > storedAt
  if (incoming.cancelled && existing.cancelled !== true) return true
  return false
}
