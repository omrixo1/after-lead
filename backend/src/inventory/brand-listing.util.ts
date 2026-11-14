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
