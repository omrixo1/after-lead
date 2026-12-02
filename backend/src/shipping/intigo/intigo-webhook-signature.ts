import { createHmac, timingSafeEqual } from 'crypto'

/** Header value: `sha256=` + hex HMAC-SHA256(rawBody, secret). */
export function intigoWebhookSignature(secret: string, rawBody: Buffer | string): string {
  const digest = createHmac('sha256', secret).update(rawBody).digest('hex')
  return `sha256=${digest}`
}

/**
 * Constant-time compare after length check.
 * Accepts `sha256=<hex>` (preferred) or bare hex for resilience.
 */
export function verifyIntigoWebhookSignature(
  secret: string,
  rawBody: Buffer | string,
  header: string | undefined,
): boolean {
  if (!secret || !header?.trim()) return false
  const expected = intigoWebhookSignature(secret, rawBody)
  const got = header.trim()
  const normalized = got.startsWith('sha256=') ? got : `sha256=${got}`
  const a = Buffer.from(expected)
  const b = Buffer.from(normalized)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}
