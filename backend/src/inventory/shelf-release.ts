/** One-off « Préparer sans colis prêt » marker stored on Order.parcelWaitJson (object, not the wait array). */
export const SHELF_RELEASE_KIND = 'shelf_release'

export type ShelfReleaseJson = {
  kind: typeof SHELF_RELEASE_KIND
  reason: string
  at: string
}

export function isShelfReleaseJson(value: unknown): value is ShelfReleaseJson {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const row = value as { kind?: unknown; reason?: unknown }
  return row.kind === SHELF_RELEASE_KIND && typeof row.reason === 'string'
}

export function shelfReleaseJson(reason: string): ShelfReleaseJson {
  return { kind: SHELF_RELEASE_KIND, reason: reason.trim().slice(0, 500), at: new Date().toISOString() }
}
