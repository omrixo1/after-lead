/**
 * Shopify Protected customer data (PCD) — custom apps created after 10 Dec 2026
 * must request level 1 + level 2 before order webhooks can be subscribed.
 * Shopify UI labels stay in English; surrounding copy is localised by the apps.
 */

/** Canonical FR path shown to operators and stored in lastError when Shopify denies PCD webhooks. */
export const SHOPIFY_PCD_ACCESS_FIX_FR =
  'Dev Dashboard → app → Settings → Access requests → Protected customer data → Manage → niveau 1 + niveau 2 (Name, Email, Phone, Address) → Request access'

export function isShopifyProtectedCustomerDataError(raw: string | null | undefined): boolean {
  if (!raw) return false
  const hay = raw.toLowerCase()
  if (hay.includes('not approved to subscribe to webhook topics containing protected customer data')) {
    return true
  }
  if (hay.includes('not approved to access protected customer data')) return true
  if (
    hay.includes('access requests') &&
    hay.includes('protected customer data') &&
    hay.includes('request access')
  ) {
    return true
  }
  if (
    hay.includes('protected customer data') &&
    (hay.includes('webhook') || hay.includes('shopify 403'))
  ) {
    return true
  }
  return false
}

/** Replace the raw Shopify PCD denial with the operator fix. Other messages pass through. */
export function rewriteShopifyProtectedCustomerDataError(
  raw: string | null | undefined,
): string | null {
  if (raw == null) return null
  return isShopifyProtectedCustomerDataError(raw) ? SHOPIFY_PCD_ACCESS_FIX_FR : raw
}

/** UI helper: show the localised fix instead of the raw Shopify / stored FR text. */
export function shopifyUserFacingError(
  raw: string | null | undefined,
  pcdFix: string,
): string | null {
  if (raw == null) return null
  return isShopifyProtectedCustomerDataError(raw) ? pcdFix : raw
}
