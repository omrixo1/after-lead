import type { AppConnection } from '@prisma/client'
import type { Request } from 'express'

import type { NormalizedOrder } from './normalized-order'
import type {
  CatalogSyncOptions,
  CatalogSyncResult,
  ExternalLocation,
  InventoryLevelSnapshot,
  NormalizedCatalogProduct,
} from './provider-catalog.types'

export type AppCategory = 'store' | 'marketplace' | 'sheet' | 'api' | 'carrier' | 'fulfillment'
/** Où vit l’intégration sur la page Apps. */
export type AppSection = 'store' | 'fulfillment'
/** Sous-groupe dans une section (transporteur, interne, 3PL, canal). */
export type AppCatalogGroup = 'channel' | 'carrier' | 'internal' | 'center'
export type AppAuthType = 'oauth' | 'api_key' | 'webhook_secret'

/**
 * Capacités déclarées honnêtement par provider.
 * Le core ne doit jamais hardcoder un provider : il lit cette matrice.
 */
export type AppCapabilities = {
  orders: {
    webhooks: boolean
    reconcile: boolean
    cancel: boolean
  }
  catalog: {
    sync: boolean
    webhooks: boolean
  }
  inventory: {
    read: boolean
    webhooks: boolean
    /** Push stock After Lead → canal (souvent false au début). */
    write: boolean
  }
  /** Multi-emplacements (Shopify) vs emplacement unique synthétique (Woo). */
  locations: boolean
  fulfillment: {
    push: boolean
  }
  abandonedCarts: boolean
  gdpr: boolean

  /**
   * @deprecated Alias plats — préférer la forme imbriquée.
   * Conservés pour compat tests / code legacy pendant la migration.
   */
  webhooks: boolean
  reconcile: boolean
  pushFulfillment: boolean
  cancel: boolean
  syncProducts: boolean
}

export function buildCapabilities(
  partial: Omit<
    AppCapabilities,
    'webhooks' | 'reconcile' | 'pushFulfillment' | 'cancel' | 'syncProducts'
  >,
): AppCapabilities {
  return {
    ...partial,
    webhooks: partial.orders.webhooks,
    reconcile: partial.orders.reconcile,
    pushFulfillment: partial.fulfillment.push,
    cancel: partial.orders.cancel,
    syncProducts: partial.catalog.sync,
  }
}

export const EMPTY_CAPABILITIES = buildCapabilities({
  orders: { webhooks: false, reconcile: false, cancel: false },
  catalog: { sync: false, webhooks: false },
  inventory: { read: false, webhooks: false, write: false },
  locations: false,
  fulfillment: { push: false },
  abandonedCarts: false,
  gdpr: false,
})

export type AppCatalogMeta = {
  key: string
  displayName: string
  logo: string
  category: AppCategory
  /** store = commandes entrantes ; fulfillment = où elles partent. */
  section: AppSection
  group: AppCatalogGroup
  authType: AppAuthType
  description: string
  comingSoon?: boolean
  capabilities: AppCapabilities
  /** Étapes d’install provider-specific (UI générique). */
  setupSteps?: Array<{ title: string; body: string }>
}

export type ConnectInput = {
  tenantId: string
  name?: string
  externalAccountId?: string
  /** OAuth codes, API keys, webhook secret, client credentials… */
  credentials?: Record<string, string>
  settings?: Record<string, unknown>
}

export type ConnectResult = {
  connection: AppConnection
  /** URL OAuth à ouvrir côté client si authType=oauth */
  redirectUrl?: string
  /** Token enregistré, webhooks en échec — le callback redirige avec un avertissement. */
  webhookWarning?: string
}

export type WebhookEventMeta = {
  eventId: string
  topic: string
}

export type FulfillmentPush = {
  trackingNumber?: string
  trackingUrl?: string
  carrier?: string
}

/**
 * Contrat unique : un nouveau provider = un dossier adapters qui implémente ceci.
 * Aucune logique commandes/inventaire ne doit brancher sur un provider nommé.
 */
export interface AppAdapter {
  readonly key: string
  readonly displayName: string
  readonly logo: string
  readonly category: AppCategory
  readonly section?: AppSection
  readonly group?: AppCatalogGroup
  readonly authType: AppAuthType
  readonly description: string
  readonly comingSoon?: boolean
  readonly capabilities: AppCapabilities

  catalogMeta(): AppCatalogMeta

  connect(input: ConnectInput): Promise<ConnectResult>
  handleOAuthCallback?(query: Record<string, string | string[] | undefined>): Promise<ConnectResult>
  disconnect(connection: AppConnection): Promise<void>

  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>, connection: AppConnection): boolean
  resolveConnection(
    headers: Record<string, string | string[] | undefined>,
    params: { connectionId?: string },
  ): Promise<string | null>
  getEventMeta(headers: Record<string, string | string[] | undefined>, body?: unknown): WebhookEventMeta
  normalizeOrder(payload: unknown): NormalizedOrder

  registerWebhooks?(connection: AppConnection): Promise<void>
  fetchOrdersSince?(connection: AppConnection, since: Date): Promise<NormalizedOrder[]>
  /**
   * True when the channel reports webhook delivery failures (for Shopify: order
   * subscriptions dropped after consecutive failed deliveries).
   */
  reportWebhookDeliveryFailure?(connection: AppConnection): Promise<boolean>
  pushFulfillment?(connection: AppConnection, orderExternalId: string, tracking: FulfillmentPush): Promise<void>
  cancelOrder?(connection: AppConnection, orderExternalId: string): Promise<void>

  /** Catalogue (capability catalog.sync). */
  fetchCatalog?(connection: AppConnection, options?: CatalogSyncOptions): Promise<NormalizedCatalogProduct[]>
  /** Sync catalogue → DB After Lead (peut déléguer à un service provider-local). */
  syncCatalog?(
    connection: AppConnection,
    options?: CatalogSyncOptions,
  ): Promise<CatalogSyncResult>

  /** Locations (capability locations). Sinon le core crée un emplacement unique. */
  fetchLocations?(connection: AppConnection): Promise<ExternalLocation[]>

  /** Lecture stock (capability inventory.read). */
  fetchInventoryLevels?(
    connection: AppConnection,
    inventoryItemIds: string[],
  ): Promise<InventoryLevelSnapshot[]>

  /** Qty disponible totale (toutes locations ou filtrée). */
  fetchInventoryAvailable?(
    connection: AppConnection,
    inventoryItemId: string,
    externalLocationId?: string | null,
  ): Promise<number | null>

  /** Qty par location pour un inventory item. */
  fetchInventoryByLocation?(
    connection: AppConnection,
    inventoryItemId: string,
  ): Promise<Map<string, number>>

  /** Push stock (capability inventory.write). */
  writeInventoryLevel?(
    connection: AppConnection,
    args: {
      inventoryItemId: string
      externalLocationId: string
      quantity: number
      /** WooCommerce : produit parent (variations) — optionnel ailleurs. */
      externalProductId?: string | null
      externalVariantId?: string | null
    },
  ): Promise<void>

  /** Rename a channel variant's SKU (« Conflits SKU › Articles différents », optional push). */
  writeVariantSku?(
    connection: AppConnection,
    args: { inventoryItemId: string; sku: string },
  ): Promise<void>
}

export type HeadersMap = Record<string, string | string[] | undefined>

export function headerValue(headers: HeadersMap, name: string): string {
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase())
  if (!key) return ''
  const v = headers[key]
  return Array.isArray(v) ? (v[0] ?? '') : String(v ?? '')
}

export function requestHeaders(req: Request): HeadersMap {
  return req.headers as HeadersMap
}
