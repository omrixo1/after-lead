const RESERVED = new Set(['api', 'app', 'www', 'admin', 'cdn', 'static'])
const PUBLIC_BASE_HOSTS = ['afterlead.io', 'afterlead.tn'] as const

/** Host transmis au backend via `X-Forwarded-Host` (résolution sous-domaine). */
export function buildDevStorefrontHost(subdomain: string): string {
  const sub = subdomain.trim().toLowerCase()
  return `${sub}.localhost`
}

export function extractSubdomainFromHost(host: string): string | null {
  const h = host.split(':')[0]?.trim().toLowerCase()
  if (!h) return null

  if (h.endsWith('.localhost')) {
    const sub = h.slice(0, -'.localhost'.length)
    if (sub && !sub.includes('.') && !RESERVED.has(sub)) return sub
    return null
  }

  if (h === 'localhost' || h === '127.0.0.1') return null

  for (const base of PUBLIC_BASE_HOSTS) {
    if (h === base || h === `www.${base}`) return null
    const suffix = `.${base}`
    if (!h.endsWith(suffix)) continue
    const sub = h.slice(0, -suffix.length)
    if (!sub || sub.includes('.')) return null
    if (RESERVED.has(sub)) return null
    return sub
  }

  return null
}

/**
 * Host pour les appels `/public/*`.
 * Priorité : host navigateur (prod) → ?subdomain= → VITE_STOREFRONT_DEV_SUBDOMAIN → override explicite.
 */
export function resolveStorefrontForwardedHost(
  explicitSubdomain?: string | null,
): string | null {
  const explicit = explicitSubdomain?.trim()
  if (explicit) return buildDevStorefrontHost(explicit)

  const fromWindow = window.location.host
  if (extractSubdomainFromHost(fromWindow)) return fromWindow

  const params = new URLSearchParams(window.location.search)
  const qsSub = params.get('subdomain')?.trim()
  if (qsSub) return buildDevStorefrontHost(qsSub)

  const hashQuery = window.location.hash.includes('?')
    ? window.location.hash.split('?')[1]
    : ''
  if (hashQuery) {
    const hashSub = new URLSearchParams(hashQuery).get('subdomain')?.trim()
    if (hashSub) return buildDevStorefrontHost(hashSub)
  }

  const envSub = (import.meta.env.VITE_STOREFRONT_DEV_SUBDOMAIN as string | undefined)?.trim()
  if (envSub) return buildDevStorefrontHost(envSub)

  return null
}
