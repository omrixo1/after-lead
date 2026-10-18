import { Logger } from '@nestjs/common'

const logger = new Logger('WebhookTimeline')

export type WebhookTiming = {
  receiptId: string
  topic: string
  externalId?: string
  orderId?: string
  /** Shopify order.created_at */
  shopifyCreatedAtMs?: number
  /** X-Shopify-Triggered-At */
  shopifyTriggeredAtMs?: number
  receivedAtMs: number
  doneAtMs?: number
  emittedAtMs?: number
}

const byReceipt = new Map<string, WebhookTiming>()

export function parseShopifyTime(raw: unknown): number | undefined {
  if (raw == null || raw === '') return undefined
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw < 1e12 ? Math.round(raw * 1000) : Math.round(raw)
  }
  const s = String(raw).trim()
  if (!s) return undefined
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s)
    return n < 1e12 ? Math.round(n * 1000) : Math.round(n)
  }
  const ms = Date.parse(s)
  return Number.isFinite(ms) ? ms : undefined
}

export function beginWebhookTiming(args: {
  receiptId: string
  topic: string
  shopifyCreatedAt?: unknown
  shopifyTriggeredAt?: unknown
  externalId?: string
}): WebhookTiming {
  const t: WebhookTiming = {
    receiptId: args.receiptId,
    topic: args.topic,
    externalId: args.externalId,
    shopifyCreatedAtMs: parseShopifyTime(args.shopifyCreatedAt),
    shopifyTriggeredAtMs: parseShopifyTime(args.shopifyTriggeredAt),
    receivedAtMs: Date.now(),
  }
  byReceipt.set(args.receiptId, t)
  return t
}

export function markWebhookDone(receiptId: string, opts?: { orderId?: string; externalId?: string }) {
  const t = byReceipt.get(receiptId)
  if (!t) return
  t.doneAtMs = Date.now()
  if (opts?.orderId) t.orderId = opts.orderId
  if (opts?.externalId) t.externalId = opts.externalId
}

export function markWebhookEmitted(receiptId: string) {
  const t = byReceipt.get(receiptId)
  if (!t) return
  t.emittedAtMs = Date.now()
  logWebhookTimeline(t)
  byReceipt.delete(receiptId)
}

/** One-line: shopify→fired→received→done→emitted (ms deltas). */
export function logWebhookTimeline(t: WebhookTiming) {
  const shopify = t.shopifyCreatedAtMs ?? t.receivedAtMs
  const fired = t.shopifyTriggeredAtMs ?? t.receivedAtMs
  const received = t.receivedAtMs
  const done = t.doneAtMs ?? received
  const emitted = t.emittedAtMs ?? done
  const d1 = fired - shopify
  const d2 = received - fired
  const d3 = done - received
  const d4 = emitted - done
  const total = emitted - shopify
  logger.log(
    `TIMELINE ${t.topic} ext=${t.externalId ?? '?'} order=${t.orderId ?? '?'} ` +
      `shopify→fired→received→done→emitted ${d1}/${d2}/${d3}/${d4}ms (total ${total}ms) ` +
      `receipt=${t.receiptId}`,
  )
}
