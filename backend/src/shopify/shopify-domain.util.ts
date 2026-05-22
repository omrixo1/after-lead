/** Normalise un domaine boutique Shopify (`*.myshopify.com`). */
export function normalizeShopifyDomain(input: string): string {
  let s = input.trim().toLowerCase().replace(/^https?:\/\//, '')
  s = (s.split('/')[0] ?? s).trim()
  if (!s.endsWith('.myshopify.com')) {
    if (!s.includes('.')) s = `${s}.myshopify.com`
  }
  return s
}
