import { createHash, randomBytes, timingSafeEqual } from 'crypto'

/** TTL du lien stable marchand / WhatsApp (state OAuth régénéré à chaque clic). */
export const INSTALL_LINK_TTL_MS = 14 * 24 * 60 * 60 * 1000

export function hashInstallToken(plain: string): string {
  return createHash('sha256').update(plain, 'utf8').digest('hex')
}

export function issueInstallTokenPlain(): string {
  return randomBytes(32).toString('base64url')
}

export function installTokenMatches(plain: string, hash: string | null | undefined): boolean {
  if (!hash) return false
  const a = Buffer.from(hashInstallToken(plain), 'utf8')
  const b = Buffer.from(hash, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function installLinkExpiresAt(now = Date.now()): Date {
  return new Date(now + INSTALL_LINK_TTL_MS)
}

export function buildStableInstallUrl(publicApiUrl: string, plainToken: string): string {
  const base = publicApiUrl.replace(/\/$/, '')
  return `${base}/apps/shopify/start/${encodeURIComponent(plainToken)}`
}
