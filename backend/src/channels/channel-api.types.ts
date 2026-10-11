import type { ChannelType } from '@prisma/client'

/** Champs canal nécessaires aux appels API / webhooks (sous-ensemble de `ChannelIntegration`). */
export type ChannelIntegrationForAdapter = {
  id: string
  tenantId: string
  type: ChannelType
  shopDomain: string | null
  accessToken: string | null
  webhookSecret?: string | null
  apiKey?: string | null
  apiSecret?: string | null
}

export type ChannelApiEnvelope = {
  status: number
  json: unknown
  text: string
  headerLink: string | null
  headerShopApiCallLimit: string | null
}

/** Client HTTP minimal par canal (REST Shopify, WooCommerce, …). */
export interface ChannelApiClient {
  get(path: string, params?: Record<string, unknown>): Promise<ChannelApiEnvelope>
  post(path: string, body: unknown): Promise<ChannelApiEnvelope>
}

export type ChannelOAuthCallbackResult = {
  accessToken: string
  shopDomain: string
  storeName?: string
  scopes?: string
}

export type ChannelWebhookRegistrationResult = {
  registered: string[]
  skipped: string[]
  failed: string[]
  /** WooCommerce : IDs webhooks enregistrés par topic. */
  webhookIds?: Record<string, number>
}
