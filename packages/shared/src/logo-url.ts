/**
 * Logo URLs stored for workspace / brand marks.
 * Shop homepage URLs (https://store.myshopify.com/) are HTML pages, not images.
 */

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|ico|avif|bmp)(\?|#|$)/i

const KNOWN_IMAGE_CDN_HOSTS = [
  'cdn.shopify.com',
  'cdn.shopifycdn.net',
  'shopifycdn.com',
]

export function isMyshopifyPageUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim())
    const host = u.hostname.toLowerCase()
    if (!host.endsWith('.myshopify.com') && host !== 'myshopify.com') return false
    const path = u.pathname.replace(/\/+$/, '') || '/'
    if (path === '/') return true
    // Shop CDN / files are images; everything else on the shop host is a page.
    if (path.startsWith('/cdn/') || path.startsWith('/s/files/')) return false
    return true
  } catch {
    return false
  }
}

export function isKnownImageCdnUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim())
    if (u.protocol !== 'https:') return false
    const host = u.hostname.toLowerCase()
    if (KNOWN_IMAGE_CDN_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return true
    if (host.endsWith('.myshopify.com') && (u.pathname.startsWith('/cdn/') || u.pathname.includes('/cdn/shop/'))) {
      return true
    }
    return false
  } catch {
    return false
  }
}

export function hasImagePathExtension(raw: string): boolean {
  try {
    return IMAGE_EXT.test(new URL(raw.trim()).pathname)
  } catch {
    return IMAGE_EXT.test(raw)
  }
}

/** data:image/… or https image-shaped URL. Does not HEAD the network. */
export function usableLogoUrl(raw: string | null | undefined): string | null {
  const t = raw?.trim() ?? ''
  if (!t) return null
  if (t.startsWith('data:image/')) return t
  if (!/^https:\/\//i.test(t)) return null
  if (isMyshopifyPageUrl(t)) return null
  try {
    // Reject non-URL strings that still start with https://
    void new URL(t)
  } catch {
    return null
  }
  return t
}
