/** Webhooks GDPR obligatoires pour la révision Shopify App Store. */
export const MANDATORY_SHOPIFY_GDPR_WEBHOOKS = [
  {
    topic: 'customers/data_request',
    path: '/shopify/webhooks/customers/data_request',
  },
  {
    topic: 'customers/redact',
    path: '/shopify/webhooks/customers/redact',
  },
  {
    topic: 'shop/redact',
    path: '/shopify/webhooks/shop/redact',
  },
] as const

export type MandatoryShopifyGdprWebhookTopic =
  (typeof MANDATORY_SHOPIFY_GDPR_WEBHOOKS)[number]['topic']
