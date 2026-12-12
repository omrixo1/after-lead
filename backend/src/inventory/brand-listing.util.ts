/** Shared helpers for BrandListing titles / upserts (catalog sync + backfill shape). */

export function brandListingTitle(productTitle: string | null | undefined, variantTitle: string | null | undefined): string {
  const p = (productTitle ?? '').trim()
  const v = (variantTitle ?? '').trim()
  if (!v || /^default( title)?$/i.test(v) || /^d[ée]faut$/i.test(v)) {
    return p || 'Produit'
  }
  if (!p || p.toLowerCase() === v.toLowerCase()) return v
  return `${p} — ${v}`
}

/** Collapse whitespace + lowercase for soft catalogue title comparisons. */
export function normalizeCatalogTitle(...parts: Array<string | null | undefined>): string {
  return parts
    .map((p) => (p ?? '').trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join(' — ')
}
