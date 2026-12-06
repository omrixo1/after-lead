export { MANUAL_DEFAULT_VARIANT_TITLE, SHOPIFY_DEFAULT_VARIANT_TITLE } from '@/lib/catalog-data-values'

/** Shopify « Default Title » or the manual « Défaut » variant — never shown in UI. */
export function isDefaultVariantTitle(title: string | null | undefined): boolean {
  const t = (title ?? '').trim()
  return !t || /^(default(\s*title)?|d[ée]faut)$/i.test(t)
}

/** Sous-titre variante, ou null si Default Title. */
export function variantSubtitle(variantTitle: string | null | undefined): string | null {
  if (isDefaultVariantTitle(variantTitle)) return null
  return (variantTitle ?? '').trim() || null
}

/**
 * Product name + variant, each distinct part once: « X — X », « X — X — X » or a variant named like its product show
 * the name a single time. « Default Title » (alone or as a part) never shows. `fallback` when nothing is left.
 */
export function displayProductTitle(
  title: string | null | undefined,
  variantTitle?: string | null,
  fallback = '',
): string {
  let shown = ''
  const out: string[] = []
  for (const part of [title, variantTitle]) {
    for (const seg of (part ?? '').split(/\s+[—–-]\s+/)) {
      const s = seg.trim()
      if (!s || isDefaultVariantTitle(s)) continue
      if (shown.includes(s.toLowerCase())) continue
      shown += `|${s.toLowerCase()}`
      out.push(s)
    }
  }
  return out.join(' — ') || fallback
}

/**
 * A cart line as two rows: the catalog product title once, and the variant only when it adds something (not
 * « Default Title », not the product title again). The line title usually arrives as « Product — Variant ».
 */
export function splitLineTitle(
  title: string | null | undefined,
  variantTitle: string | null | undefined,
  fallback = '',
): { product: string; variant: string | null } {
  const variant = variantSubtitle(variantTitle)
  const key = (x: string) => x.trim().toLowerCase()
  const segments = (title ?? '')
    .split(/\s+[—–-]\s+/)
    .map((x) => x.trim())
    .filter((x) => x && !isDefaultVariantTitle(x))
  const kept = segments.filter((x) => !variant || key(x) !== key(variant))
  const parts = (kept.length ? kept : segments).filter((x, i, all) => all.findIndex((y) => key(y) === key(x)) === i)
  const product = parts.join(' — ') || variant || fallback
  return { product, variant: variant && key(variant) !== key(product) ? variant : null }
}

/** Libellé produit (+ variante seulement si utile). */
export function formatVariantLabel(
  productTitle: string,
  variantTitle?: string | null,
  sku?: string | null,
): string {
  const name = displayProductTitle(productTitle, variantTitle)
  return sku ? `${name} (${sku})` : name
}
