import { planShopifyWebhookSync, SHOPIFY_WEBHOOK_TOPICS } from './shopify-webhook-sync'

const CURRENT = 'https://new.trycloudflare.com/webhooks/shopify'
const OLD = 'https://old.trycloudflare.com/webhooks/shopify'

describe('planShopifyWebhookSync', () => {
  it('garde les subscriptions déjà sur l’URL courante', () => {
    const plan = planShopifyWebhookSync({
      callbackUrl: CURRENT,
      subscriptions: SHOPIFY_WEBHOOK_TOPICS.map((topic, i) => ({
        id: `gid://shopify/WebhookSubscription/${i}`,
        topic,
        callbackUrl: CURRENT,
      })),
    })
    expect(plan.every((a) => a.op === 'keep')).toBe(true)
    expect(plan).toHaveLength(SHOPIFY_WEBHOOK_TOPICS.length)
  })

  it('met à jour quand l’URL a changé (pas de create en double)', () => {
    const plan = planShopifyWebhookSync({
      callbackUrl: CURRENT,
      subscriptions: SHOPIFY_WEBHOOK_TOPICS.map((topic, i) => ({
        id: `gid://shopify/WebhookSubscription/${i}`,
        topic,
        callbackUrl: OLD,
      })),
    })
    expect(plan.filter((a) => a.op === 'update')).toHaveLength(SHOPIFY_WEBHOOK_TOPICS.length)
    expect(plan.filter((a) => a.op === 'create')).toHaveLength(0)
    expect(plan.filter((a) => a.op === 'delete')).toHaveLength(0)
    for (const a of plan) {
      if (a.op === 'update') expect(a.callbackUrl).toBe(CURRENT)
    }
  })

  it('crée les topics manquants', () => {
    const plan = planShopifyWebhookSync({
      callbackUrl: CURRENT,
      subscriptions: [
        {
          id: 'gid://shopify/WebhookSubscription/1',
          topic: 'ORDERS_CREATE',
          callbackUrl: CURRENT,
        },
      ],
    })
    expect(plan.find((a) => a.topic === 'ORDERS_CREATE')?.op).toBe('keep')
    expect(plan.filter((a) => a.op === 'create').map((a) => a.topic).sort()).toEqual(
      [
        'APP_UNINSTALLED',
        'ORDERS_CANCELLED',
        'ORDERS_UPDATED',
        'PRODUCTS_CREATE',
        'PRODUCTS_DELETE',
        'PRODUCTS_UPDATE',
      ].sort(),
    )
  })

  it('supprime les doublons (ancienne URL) quand une subscription correcte existe', () => {
    const plan = planShopifyWebhookSync({
      callbackUrl: CURRENT,
      subscriptions: [
        {
          id: 'gid://keep',
          topic: 'ORDERS_CREATE',
          callbackUrl: CURRENT,
        },
        {
          id: 'gid://old',
          topic: 'ORDERS_CREATE',
          callbackUrl: OLD,
        },
        {
          id: 'gid://other-old',
          topic: 'ORDERS_CREATE',
          callbackUrl: 'https://unknown.example/webhooks/shopify',
        },
      ],
    })
    const creates = plan.filter((a) => a.topic === 'ORDERS_CREATE')
    expect(creates.find((a) => a.op === 'keep')).toMatchObject({ id: 'gid://keep' })
    expect(creates.filter((a) => a.op === 'delete').map((a) => (a.op === 'delete' ? a.id : ''))).toEqual(
      expect.arrayContaining(['gid://old', 'gid://other-old']),
    )
    expect(creates.filter((a) => a.op === 'create')).toHaveLength(0)
    expect(creates.filter((a) => a.op === 'update')).toHaveLength(0)
  })

  it('update une URL obsolète et delete les extras du même topic', () => {
    const plan = planShopifyWebhookSync({
      callbackUrl: CURRENT,
      subscriptions: [
        { id: 'gid://a', topic: 'ORDERS_UPDATED', callbackUrl: OLD },
        { id: 'gid://b', topic: 'ORDERS_UPDATED', callbackUrl: 'https://other/hook' },
      ],
    })
    const forTopic = plan.filter((a) => a.topic === 'ORDERS_UPDATED')
    expect(forTopic.find((a) => a.op === 'update')).toMatchObject({ id: 'gid://a', callbackUrl: CURRENT })
    expect(forTopic.filter((a) => a.op === 'delete')).toHaveLength(1)
    expect(forTopic.find((a) => a.op === 'delete')).toMatchObject({ id: 'gid://b' })
  })

  it('ignore les topics hors scope', () => {
    const plan = planShopifyWebhookSync({
      callbackUrl: CURRENT,
      subscriptions: [
        { id: 'gid://x', topic: 'CUSTOMERS_CREATE', callbackUrl: OLD },
      ],
    })
    expect(plan.every((a) => a.topic !== 'CUSTOMERS_CREATE')).toBe(true)
    expect(plan.filter((a) => a.op === 'create')).toHaveLength(SHOPIFY_WEBHOOK_TOPICS.length)
  })
})
