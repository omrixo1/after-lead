/** Masquage PII / secrets pour le journal d’activité. */

const SECRET_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'apiKey',
  'api_key',
  'secret',
  'clientSecret',
  'authorization',
  'cookie',
  'credentials',
])

const PII_KEYS = new Set([
  'phone',
  'customerPhone',
  'shippingPhone',
  'email',
  'customerEmail',
  'address',
  'shippingAddress',
  'line1',
  'line2',
])

export function maskPhone(raw: unknown): string {
  const s = String(raw ?? '').replace(/\D/g, '')
  if (s.length < 4) return '***'
  if (s.length >= 8) return `${s.slice(0, 2)} *** ${s.slice(-3)}`
  return `${s.slice(0, 2)}***`
}

export function maskAddress(raw: unknown): string {
  const s = String(raw ?? '').trim()
  if (!s) return '—'
  if (s.length <= 8) return '***'
  return `${s.slice(0, 6)}…`
}

export function maskEmail(raw: unknown): string {
  const s = String(raw ?? '')
  const at = s.indexOf('@')
  if (at < 1) return '***'
  return `${s[0]}***${s.slice(at)}`
}

export function isSecretKey(key: string): boolean {
  const k = key.toLowerCase()
  if (SECRET_KEYS.has(key) || SECRET_KEYS.has(k)) return true
  return /password|secret|token|apikey|credential/i.test(key)
}

export function isPiiKey(key: string): boolean {
  return PII_KEYS.has(key) || /phone|email|address/i.test(key)
}

export type ChangeEntry = { before: unknown; after: unknown }

/**
 * Produit un objet changes masqué.
 * @param revealPii si false (défaut à l’écriture), masque téléphone/adresse/email.
 */
export function maskChanges(
  changes: Record<string, ChangeEntry> | null | undefined,
  opts?: { revealPii?: boolean },
): Record<string, ChangeEntry> | null {
  if (!changes || typeof changes !== 'object') return null
  const out: Record<string, ChangeEntry> = {}
  for (const [key, val] of Object.entries(changes)) {
    if (!val || typeof val !== 'object') continue
    if (isSecretKey(key)) {
      out[key] = { before: '[redacted]', after: '[redacted]' }
      continue
    }
    let before = val.before
    let after = val.after
    if (!opts?.revealPii && isPiiKey(key)) {
      if (/phone/i.test(key)) {
        before = before == null ? before : maskPhone(before)
        after = after == null ? after : maskPhone(after)
      } else if (/email/i.test(key)) {
        before = before == null ? before : maskEmail(before)
        after = after == null ? after : maskEmail(after)
      } else {
        before = before == null ? before : maskAddress(before)
        after = after == null ? after : maskAddress(after)
      }
    }
    out[key] = { before, after }
  }
  return out
}

/** Tronque une IP en /24 (IPv4) ou /48 approximatif (IPv6). */
export function truncateIp(ip: string | null | undefined): string | null {
  if (!ip) return null
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`
  if (ip.includes(':')) {
    const parts = ip.split(':').slice(0, 3)
    return `${parts.join(':')}:/48`
  }
  return ip.slice(0, 32)
}

export function shortUserAgent(ua: string | null | undefined): string | null {
  if (!ua) return null
  return ua.slice(0, 120)
}
