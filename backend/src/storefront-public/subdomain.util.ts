const RESERVED_SUBDOMAINS = new Set(['api', 'app', 'www', 'admin', 'cdn', 'static'])

const PUBLIC_BASE_HOSTS = ['afterlead.io', 'afterlead.tn'] as const

/** Host effectif (derrière reverse proxy). */
export function resolveRequestHost(
  headers: Record<string, string | string[] | undefined>,
): string {
  const forwarded = headers['x-forwarded-host'] ?? headers['X-Forwarded-Host']
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded
  if (typeof raw === 'string' && raw.trim()) {
    return raw.split(',')[0]?.trim() ?? ''
  }
  const host = headers.host ?? headers.Host
  return (Array.isArray(host) ? host[0] : host)?.trim() ?? ''
}

/**
 * Extrait le sous-domaine boutique depuis le host (ex. maboutique.afterlead.io → maboutique).
 * Ne lit jamais query/body — résolution host-only.
 */
export function extractSubdomainFromHost(host: string): string | null {
  const h = host.split(':')[0]?.trim().toLowerCase()
  if (!h) return null

  if (h.endsWith('.localhost')) {
    const sub = h.slice(0, -'.localhost'.length)
    if (sub && !sub.includes('.') && !RESERVED_SUBDOMAINS.has(sub)) return sub
    return null
  }

  if (h === 'localhost' || h === '127.0.0.1') return null

  for (const base of PUBLIC_BASE_HOSTS) {
    if (h === base || h === `www.${base}`) return null
    const suffix = `.${base}`
    if (!h.endsWith(suffix)) continue
    const sub = h.slice(0, -suffix.length)
    if (!sub || sub.includes('.')) return null
    if (RESERVED_SUBDOMAINS.has(sub)) return null
    return sub
  }

  return null
}
