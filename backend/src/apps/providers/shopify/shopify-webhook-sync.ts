/** Topics webhook Shopify gérés par After Lead. */
export const SHOPIFY_WEBHOOK_TOPICS = [
  'ORDERS_CREATE',
  'ORDERS_UPDATED',
  'ORDERS_CANCELLED',
  'PRODUCTS_CREATE',
  'PRODUCTS_UPDATE',
  'PRODUCTS_DELETE',
  'INVENTORY_LEVELS_UPDATE',
  'APP_UNINSTALLED',
] as const

export type ShopifyWebhookTopic = (typeof SHOPIFY_WEBHOOK_TOPICS)[number]

export type ShopifyWebhookSyncAction =
  | { op: 'keep'; topic: string; id: string; callbackUrl: string }
  | { op: 'update'; topic: string; id: string; callbackUrl: string }
  | { op: 'create'; topic: string; callbackUrl: string }
  | { op: 'delete'; topic: string; id: string; callbackUrl: string | null }

export type ShopifyWebhookExisting = {
  id: string
  topic: string
  callbackUrl: string | null
}

/**
 * Planifie keep / update / create / delete pour aligner les subscriptions
 * Shopify sur le callback courant, sans doublons.
 */
export function planShopifyWebhookSync(args: {
  topics?: readonly string[]
  callbackUrl: string
  subscriptions: ShopifyWebhookExisting[]
}): ShopifyWebhookSyncAction[] {
  const topics = args.topics ?? SHOPIFY_WEBHOOK_TOPICS
  const topicSet = new Set(topics)
  const byTopic = new Map<string, ShopifyWebhookExisting[]>()

  for (const sub of args.subscriptions) {
    if (!sub.id || !topicSet.has(sub.topic)) continue
    const list = byTopic.get(sub.topic) ?? []
    list.push(sub)
    byTopic.set(sub.topic, list)
  }

  const actions: ShopifyWebhookSyncAction[] = []

  for (const topic of topics) {
    const list = byTopic.get(topic) ?? []
    const matching = list.filter((s) => s.callbackUrl === args.callbackUrl)
    const others = list.filter((s) => s.callbackUrl !== args.callbackUrl)

    if (matching.length > 0) {
      const [keep, ...dupes] = matching
      actions.push({
        op: 'keep',
        topic,
        id: keep.id,
        callbackUrl: args.callbackUrl,
      })
      for (const d of dupes) {
        actions.push({ op: 'delete', topic, id: d.id, callbackUrl: d.callbackUrl })
      }
      for (const o of others) {
        actions.push({ op: 'delete', topic, id: o.id, callbackUrl: o.callbackUrl })
      }
      continue
    }

    if (others.length > 0) {
      const [update, ...rest] = others
      actions.push({
        op: 'update',
        topic,
        id: update.id,
        callbackUrl: args.callbackUrl,
      })
      for (const o of rest) {
        actions.push({ op: 'delete', topic, id: o.id, callbackUrl: o.callbackUrl })
      }
      continue
    }

    actions.push({ op: 'create', topic, callbackUrl: args.callbackUrl })
  }

  return actions
}

/** Shopify renvoie cette erreur quand le callback est déjà enregistré pour le topic — OK idempotent. */
export function isBenignWebhookAlreadyTaken(message: string): boolean {
  return /already been taken/i.test(message)
}
