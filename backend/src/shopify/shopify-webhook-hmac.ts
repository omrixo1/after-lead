import * as crypto from 'crypto'

/** Vérifie X-Shopify-Hmac-Sha256 = base64(HMAC-SHA256(rawBody, app client secret)). */
export function verifyShopifyWebhookHmac(
  rawBody: string | Buffer,
  hmacHeader: string | undefined,
  clientSecret: string,
): boolean {
  const provided = hmacHeader?.trim()
  const secret = clientSecret.trim()
  if (!provided || !secret) return false

  const body =
    typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8')
  const digest = crypto
    .createHmac('sha256', secret)
    .update(body, 'utf8')
    .digest('base64')

  try {
    return crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(provided))
  } catch {
    return false
  }
}
