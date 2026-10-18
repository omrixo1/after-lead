/**
 * Normalise un id externe provider (GID GraphQL, URL, ou digits) → forme comparable.
 * Générique : pas de préfixe Shopify hardcodé dans la logique métier.
 */
export function normalizeExternalId(raw: string | number | null | undefined): string {
  if (raw == null) return ''
  const s = String(raw).trim()
  if (!s) return ''
  const m = s.match(/\/(\d+)\s*$/)
  if (m?.[1]) return m[1]
  if (/^\d+$/.test(s)) return s
  return s
}

export function externalIdsMatch(
  a: string | number | null | undefined,
  b: string | number | null | undefined,
): boolean {
  const na = normalizeExternalId(a)
  const nb = normalizeExternalId(b)
  if (!na || !nb) {
    const sa = a == null ? '' : String(a).trim()
    const sb = b == null ? '' : String(b).trim()
    return Boolean(sa && sb && sa === sb)
  }
  return na === nb
}

/** Match stocké vs (locationId + legacy optionnel). */
export function warehouseLocationMatches(
  stored: string | null | undefined,
  locationId: string,
  legacyId?: string | null,
): boolean {
  if (!stored?.trim()) return false
  if (externalIdsMatch(stored, locationId)) return true
  if (legacyId && externalIdsMatch(stored, legacyId)) return true
  return false
}
