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

/** Titre produit affiché — jamais « Default Title » (seul ou en suffixe). `fallback` when both are empty. */
export function displayProductTitle(
  title: string | null | undefined,
  variantTitle?: string | null,
  fallback = '',
): string {
  const cleanVariant = variantSubtitle(variantTitle)
  let base = (title ?? '').trim()
  base = base
    .replace(/\s*[—–-]\s*Default Title$/i, '')
    .replace(/^Default Title$/i, '')
    .trim()
  if (!base) return cleanVariant || fallback
  if (cleanVariant && !base.toLowerCase().includes(cleanVariant.toLowerCase())) {
    return `${base} — ${cleanVariant}`
  }
  return base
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
