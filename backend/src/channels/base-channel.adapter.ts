import type { ChannelType, OrderStatus } from '@prisma/client'

import type {
  ChannelApiClient,
  ChannelIntegrationForAdapter,
  ChannelOAuthCallbackResult,
  ChannelWebhookRegistrationResult,
} from './channel-api.types'

export type {
  ChannelApiClient,
  ChannelApiEnvelope,
  ChannelIntegrationForAdapter,
  ChannelOAuthCallbackResult,
  ChannelWebhookRegistrationResult,
} from './channel-api.types'

/** Ligne de catalogue canal → synchronisation inventaire / mappings. */
export type ChannelCatalogVariant = {
  sourceVariantId: string
  sourceProductId: string | null
  channelSku?: string | null
  name: string
  price?: number | null
  /** Quantité chez le canal (ex. Shopify `inventory_quantity`) — pour import initial ERP uniquement. */
  inventoryQuantity?: number | null
}

export interface NormalizedOrderLineItem {
  /** Identifiant variante côté canal (ex. Shopify `variant_id`). */
  sourceVariantId?: string
  sourceProductId?: string
  channelType: ChannelType
  channelSku?: string | null
  name: string
  quantity: number
  price: number | null
}

export interface NormalizedOrder {
  sourceOrderId: string
  sourceOrderNumber: string | null
  status: OrderStatus
  fulfillmentStatus: string | null
  financialStatus: string | null
  customerName: string | null
  customerPhone: string | null
  customerEmail: string | null
  shippingAddress: Record<string, unknown> | null
  totalPrice: number
  currency: string
  lineItems: NormalizedOrderLineItem[]
  rawPayload: Record<string, unknown>
  sourceCreatedAt: Date | null
  sourceUpdatedAt: Date | null
  sourceCancelledAt: Date | null
  sourceClosedAt: Date | null
}

export type ChannelOAuthUrlParams = {
  tenantId: string
  redirectUri: string
  state: string
  /** Domaine boutique / site (ex. `*.myshopify.com`). */
  shopDomain?: string
  /** OAuth `client_id` déjà résolu (DB / .env) — requis pour Shopify si absent de l’environnement global. */
  clientId?: string
}

export type ChannelOAuthCallbackParams = {
  code: string
  state: string
  tenantId: string
  redirectUri: string
  /** Paramètres additionnels (ex. Shopify `shop` en query OAuth). */
  channelParams?: Record<string, string>
}

export abstract class BaseChannelAdapter {
  abstract readonly type: ChannelType

  abstract normalizeOrder(orderPayload: Record<string, unknown>): NormalizedOrder

  abstract fetchOrders(
    integration: ChannelIntegrationForAdapter,
    params?: Record<string, string | number | boolean | null | undefined>,
  ): Promise<Record<string, unknown>[]>

  abstract fetchOne(
    integration: ChannelIntegrationForAdapter,
    sourceOrderId: string,
  ): Promise<Record<string, unknown> | null>

  abstract verifyWebhookSignature(
    payload: Record<string, unknown>,
    headers: Record<string, string | string[] | undefined>,
    integration?: { webhookSecret?: string | null } | null,
    rawBody?: string | Buffer,
  ): boolean

  abstract handleWebhook(args: {
    payload: Record<string, unknown>
    headers: Record<string, string | string[] | undefined>
  }): Promise<{ integrationId?: string; order: Record<string, unknown> } | null>

  /** URL d’autorisation OAuth (vide ou erreur si le canal ne gère pas OAuth). */
  abstract getOAuthUrl(params: ChannelOAuthUrlParams): string

  /** Échange du code OAuth contre un jeton d’accès. */
  abstract handleOAuthCallback(params: ChannelOAuthCallbackParams): Promise<ChannelOAuthCallbackResult>

  /** Client REST pour ce canal (jetons issus de `integration`). */
  abstract getApiClient(integration: ChannelIntegrationForAdapter): ChannelApiClient

  /**
   * Vérifie qu’une requête HTTP provient du canal (ex. HMAC webhook).
   * `body` est le corps déjà parsé ou brut selon le point d’entrée.
   */
  abstract verifyRequest(headers: Record<string, string>, body: unknown): boolean

  abstract registerWebhooks(params: {
    integration: ChannelIntegrationForAdapter
    backendPublicUrl: string
    webhookSecret: string
  }): Promise<ChannelWebhookRegistrationResult>

  abstract getRegisteredWebhooks(integration: ChannelIntegrationForAdapter): Promise<unknown[]>

  abstract deleteWebhook(integration: ChannelIntegrationForAdapter, webhookId: string): Promise<void>

  /** Import catalogue (produits actifs / variantes). Défaut : non supporté par le canal. */
  syncProducts(_args: {
    shopDomain?: string | null
    accessToken?: string | null
    apiKey?: string | null
    apiSecret?: string | null
  }): Promise<ChannelCatalogVariant[]> {
    return Promise.resolve([])
  }
}
