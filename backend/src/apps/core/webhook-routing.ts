/**
 * Per-connection webhook routing.
 *
 * Each Shopify store is its own custom app with its own secret, so its webhooks
 * should land on `/webhooks/shopify/:connectionId` and be HMAC-checked with that
 * connection's secret only. Connections created before this change keep the shared
 * `/webhooks/shopify` URL (still resolved by `x-shopify-shop-domain`) until the owner
 * migrates them explicitly — we never rewrite a real client's Shopify webhooks silently.
 */
export const WEBHOOK_ROUTING_SETTING = 'webhookRouting'
export const WEBHOOK_ROUTING_CONNECTION = 'connection'

export function usesConnectionWebhookRoute(settings: unknown): boolean {
  return (
    !!settings &&
    typeof settings === 'object' &&
    (settings as Record<string, unknown>)[WEBHOOK_ROUTING_SETTING] === WEBHOOK_ROUTING_CONNECTION
  )
}

export function expectedWebhookCallbackUrl(
  baseUrl: string,
  provider: string,
  connection?: { id: string; settings?: unknown } | null,
): string {
  const base = baseUrl.replace(/\/$/, '')
  return connection && usesConnectionWebhookRoute(connection.settings)
    ? `${base}/webhooks/${provider}/${connection.id}`
    : `${base}/webhooks/${provider}`
}

function normalizeShop(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '')
}

/**
 * On `/webhooks/shopify/:connectionId` the shop-domain header (when sent) must be this
 * connection's shop. Defence in depth on top of the per-connection HMAC.
 */
export function shopDomainMatchesConnection(headerShop: string, connectionShop: string): boolean {
  if (!headerShop.trim()) return true
  return normalizeShop(headerShop) === normalizeShop(connectionShop)
}
