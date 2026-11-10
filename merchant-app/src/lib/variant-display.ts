/** Titre Shopify mono-variante — ne jamais l’afficher en UI. */
export const SHOPIFY_DEFAULT_VARIANT_TITLE = 'Default Title'

/** Titre enregistré pour la variante unique d’un produit créé à la main (donnée, non traduite). */
export const MANUAL_DEFAULT_VARIANT_TITLE = 'Défaut'

export function isDefaultVariantTitle(title: string | null | undefined): boolean {
  const t = (title ?? '').trim()
  return !t || /^default(\s*title)?$/i.test(t)
}

/** Sous-titre variante, ou null si Default Title. */
export function variantSubtitle(variantTitle: string | null | undefined): string | null {
  if (isDefaultVariantTitle(variantTitle)) return null
  return (variantTitle ?? '').trim() || null
}

/** Titre produit affiché — jamais « Default Title » (seul ou en suffixe). */
export function displayProductTitle(
  title: string | null | undefined,
  variantTitle?: string | null,
): string {
  const cleanVariant = variantSubtitle(variantTitle)
  let base = (title ?? '').trim()
  base = base
    .replace(/\s*[—–-]\s*Default Title$/i, '')
    .replace(/^Default Title$/i, '')
    .trim()
  if (!base) return cleanVariant || 'Article'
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
