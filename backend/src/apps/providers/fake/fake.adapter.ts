import type { AppConnection } from '@prisma/client'

import type {
  AppAdapter,
  AppCatalogMeta,
  ConnectInput,
  ConnectResult,
  HeadersMap,
  WebhookEventMeta,
} from '../../core/app-adapter.interface'
import { buildCapabilities } from '../../core/app-adapter.interface'
import type { NormalizedOrder } from '../../core/normalized-order'
import type {
  CatalogSyncOptions,
  CatalogSyncResult,
  ExternalLocation,
  NormalizedCatalogProduct,
} from '../../core/provider-catalog.types'

/**
 * Adaptateur in-memory pour prouver que le core tourne sans Shopify.
 * Toutes les capabilities sont true (sauf write / abandoned / gdpr).
 */
export class FakeProviderAdapter implements AppAdapter {
  readonly key = 'fake'
  readonly displayName = 'Fake Provider'
  readonly logo = '/apps/custom-api.svg'
  readonly category = 'store' as const
  readonly authType = 'api_key' as const
  readonly description = 'Provider de test in-memory.'
  readonly capabilities = buildCapabilities({
    orders: { webhooks: true, reconcile: true, cancel: true },
    catalog: { sync: true, webhooks: true },
    inventory: { read: true, webhooks: true, write: false },
    locations: true,
    fulfillment: { push: true },
    abandonedCarts: false,
    gdpr: false,
  })

  private catalog: NormalizedCatalogProduct[] = []
  private locations: ExternalLocation[] = [
    {
      id: 'loc-1',
      legacyId: '1',
      name: 'Entrepôt Fake',
      address: null,
      address1: null,
      city: null,
      province: null,
      isActive: true,
    },
  ]
  private inventory = new Map<string, Map<string, number>>()
  private orders: NormalizedOrder[] = []

  seedCatalog(products: NormalizedCatalogProduct[]) {
    this.catalog = products
  }

  seedInventory(inventoryItemId: string, byLocation: Record<string, number>) {
    this.inventory.set(inventoryItemId, new Map(Object.entries(byLocation)))
  }

  catalogMeta(): AppCatalogMeta {
    return {
      key: this.key,
      displayName: this.displayName,
      logo: this.logo,
      category: this.category,
      section: 'store',
      group: 'channel',
      authType: this.authType,
      description: this.description,
      capabilities: this.capabilities,
    }
  }

  async connect(input: ConnectInput): Promise<ConnectResult> {
    return {
      connection: {
        id: 'fake-conn',
        tenantId: input.tenantId,
        provider: this.key,
        name: input.name ?? 'Fake',
        externalAccountId: 'fake-account',
        status: 'CONNECTED',
        credentialsEnc: '',
        settings: {},
        createdAt: new Date(),
        updatedAt: new Date(),
        lastError: null,
        lastSyncAt: null,
        lastReconciledAt: null,
        lastReconcileError: null,
        lastWebhookAt: null,
        lastBootResyncError: null,
        lastRegisteredCallbackUrl: null,
        authFailureCount: 0,
      } as unknown as AppConnection,
    }
  }

  async disconnect(_connection: AppConnection): Promise<void> {}

  verifyWebhook(_rawBody: Buffer, _headers: HeadersMap, _connection: AppConnection): boolean {
    return true
  }

  async resolveConnection(
    _headers: HeadersMap,
    params: { connectionId?: string },
  ): Promise<string | null> {
    return params.connectionId ?? 'fake-conn'
  }

  getEventMeta(_headers: HeadersMap): WebhookEventMeta {
    return { eventId: 'fake-evt', topic: 'orders/updated' }
  }

  normalizeOrder(payload: unknown): NormalizedOrder {
    return payload as NormalizedOrder
  }

  async fetchOrdersSince(_connection: AppConnection, _since: Date): Promise<NormalizedOrder[]> {
    return this.orders
  }

  async fetchCatalog(
    _connection: AppConnection,
    _options?: CatalogSyncOptions,
  ): Promise<NormalizedCatalogProduct[]> {
    return this.catalog
  }

  async syncCatalog(
    _connection: AppConnection,
    _options?: CatalogSyncOptions,
  ): Promise<CatalogSyncResult> {
    return {
      productsUpserted: this.catalog.length,
      variantsUpserted: this.catalog.reduce((n, p) => n + p.variants.length, 0),
      mappingsUpserted: this.catalog.reduce((n, p) => n + p.variants.length, 0),
    }
  }

  async fetchLocations(_connection: AppConnection): Promise<ExternalLocation[]> {
    return this.locations
  }

  async fetchInventoryAvailable(
    _connection: AppConnection,
    inventoryItemId: string,
    externalLocationId?: string | null,
  ): Promise<number | null> {
    const byLoc = this.inventory.get(inventoryItemId)
    if (!byLoc) return null
    if (externalLocationId) return byLoc.get(externalLocationId) ?? null
    let sum = 0
    for (const q of byLoc.values()) sum += q
    return sum
  }

  async fetchInventoryByLocation(
    _connection: AppConnection,
    inventoryItemId: string,
  ): Promise<Map<string, number>> {
    return new Map(this.inventory.get(inventoryItemId) ?? [])
  }
}
