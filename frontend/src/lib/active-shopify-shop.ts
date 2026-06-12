const STORAGE_KEY = 'erp_active_shopify_domain'
export const ACTIVE_SHOPIFY_SHOP_CHANGED_EVENT = 'erp:active-shopify-shop-changed'

/** Évite des lectures localStorage répétées à chaque rendu / effet. */
let memoryCachedDomain: string | null | undefined

export function getActiveShopifyShopDomain(): string | null {
  if (memoryCachedDomain !== undefined) return memoryCachedDomain
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    memoryCachedDomain = v?.trim() || null
  } catch {
    memoryCachedDomain = null
  }
  return memoryCachedDomain
}

export function setActiveShopifyShopDomain(shopDomain: string | null) {
  const next = shopDomain?.trim() || null
  if (next === memoryCachedDomain) return
  memoryCachedDomain = next
  try {
    if (memoryCachedDomain) localStorage.setItem(STORAGE_KEY, memoryCachedDomain)
    else localStorage.removeItem(STORAGE_KEY)
    window.dispatchEvent(new Event(ACTIVE_SHOPIFY_SHOP_CHANGED_EVENT))
  } catch {
    /* private mode / quota */
  }
}
