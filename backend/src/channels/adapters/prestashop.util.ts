/** Normalise l’URL boutique PrestaShop (https, sans slash final). */
export function normalizePrestaShopSiteUrl(raw: string): string {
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
    throw new Error('Invalid PrestaShop site URL')
  }
}

export function prestashopSiteUrlsMatch(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  if (!a?.trim() || !b?.trim()) return false
  try {
    return normalizePrestaShopSiteUrl(a) === normalizePrestaShopSiteUrl(b)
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

/** Valeur scalaire PrestaShop (souvent chaîne même pour les nombres). */
export function psField(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'object') return ''
  return String(value).trim()
}

export function psNumber(value: unknown): number {
  const n = Number.parseFloat(psField(value).replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

export function psInt(value: unknown): number {
  const n = Number.parseInt(psField(value), 10)
  return Number.isFinite(n) ? n : 0
}

/** Formate une date ISO pour le filtre PrestaShop `filter[date_upd]`. */
export function formatPrestaShopFilterDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 19).replace('T', ' ')
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
}

/** Extrait une liste de ressources depuis une réponse JSON webservice. */
export function extractPrestaShopList(
  json: unknown,
  plural: string,
  singular: string,
): Record<string, unknown>[] {
  if (!json || typeof json !== 'object') return []
  const root = json as Record<string, unknown>
  const ps = root.prestashop
  const container =
    ps && typeof ps === 'object' ? (ps as Record<string, unknown>) : root
  const raw = container[plural] ?? container[singular]
  if (raw == null) return []
  if (Array.isArray(raw)) {
    return raw.filter((x) => x && typeof x === 'object') as Record<string, unknown>[]
  }
  if (typeof raw === 'object') return [raw as Record<string, unknown>]
  return []
}

/** Extrait une ressource unique depuis une réponse JSON webservice. */
export function extractPrestaShopOne(
  json: unknown,
  singular: string,
): Record<string, unknown> | null {
  if (!json || typeof json !== 'object') return null
  const root = json as Record<string, unknown>
  const ps = root.prestashop
  const container =
    ps && typeof ps === 'object' ? (ps as Record<string, unknown>) : root
  const raw = container[singular]
  if (!raw || typeof raw !== 'object') return null
  return raw as Record<string, unknown>
}
