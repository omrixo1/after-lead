/** Normalise l’URL boutique WooCommerce (https, sans slash final). */
export function normalizeWooCommerceSiteUrl(raw: string): string {
  let s = raw.trim()
  if (!s) throw new Error('Site URL is required')
  if (!/^https?:\/\//i.test(s)) {
    s = `https://${s}`
  }
  try {
    const u = new URL(s)
    u.pathname = u.pathname.replace(/\/+$/, '') || ''
    u.search = ''
    u.hash = ''
    return u.toString().replace(/\/$/, '')
  } catch {
    throw new Error('Invalid WooCommerce site URL')
  }
}

export function wooCommerceSiteUrlsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a?.trim() || !b?.trim()) return false
  try {
    return normalizeWooCommerceSiteUrl(a) === normalizeWooCommerceSiteUrl(b)
  } catch {
    return a.trim().toLowerCase() === b.trim().toLowerCase()
  }
}

export function headerFirst(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase())
  if (!key) return undefined
  const v = headers[key]
  return Array.isArray(v) ? v[0] : v
}
