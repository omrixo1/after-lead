/**
 * Affiche une référence commande avec un seul « # ».
 * `externalNumber` Shopify/EasySell contient déjà souvent « #1026 ».
 */
export function formatOrderRef(
  externalNumber: string | null | undefined,
  fallbackId?: string | null,
): string {
  const raw = (externalNumber ?? '').trim()
  if (raw) {
    return raw.startsWith('#') ? raw : `#${raw}`
  }
  const id = (fallbackId ?? '').trim()
  if (!id) return '—'
  const short = id.length > 8 ? id.slice(0, 8) : id
  return short.startsWith('#') ? short : `#${short}`
}

/** Public order number only: Shopify/Woo `externalNumber`, else the `#M…` manual/lead number. Never the internal id. */
export function formatOrderNumber(externalNumber: string | null | undefined): string {
  const raw = (externalNumber ?? '').trim()
  if (!raw) return '—'
  return raw.startsWith('#') ? raw : `#${raw}`
}
