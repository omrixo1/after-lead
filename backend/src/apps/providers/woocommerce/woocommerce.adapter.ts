import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { AppConnection } from '@prisma/client'
import { randomBytes } from 'crypto'

import { apiMessage } from '../../../common/api-text'
import type {
  AppAdapter,
  AppCatalogMeta,
  ConnectInput,
  ConnectResult,
  HeadersMap,
  WebhookEventMeta,
} from '../../core/app-adapter.interface'
import { buildCapabilities, headerValue } from '../../core/app-adapter.interface'
import { ConnectionsService } from '../../core/connections.service'
import { CredentialsCryptoService } from '../../core/credentials-crypto'
import type { NormalizedOrder } from '../../core/normalized-order'
import type { ExternalLocation, NormalizedCatalogProduct } from '../../core/provider-catalog.types'
import { ProviderAuthError } from '../../core/provider-auth-error'
import { assertSafePublicHttpsUrl } from '../../core/site-url'
import { getExternalWebhookMutationBlockReason } from '../../../common/external-webhook-guard'
import {
  wooDefaultLocation,
  wooFetchCatalog,
  wooFetchInventoryAvailable,
  wooSetStockQuantity,
  WOO_DEFAULT_LOCATION_ID,
} from './woocommerce-catalog'
import { mapWooOrder } from './woocommerce-mapper'
import { type WooCredentials, verifyWooSignature } from './woocommerce-verify'

@Injectable()
export class WooCommerceAdapter implements AppAdapter {
  private readonly logger = new Logger(WooCommerceAdapter.name)
  readonly key = 'woocommerce'
  readonly displayName = 'WooCommerce'
  readonly logo = '/apps/woocommerce.svg'
  readonly category = 'store' as const
  readonly authType = 'api_key' as const
  readonly description = 'Recevez les commandes de votre boutique WooCommerce.'
  readonly capabilities = buildCapabilities({
    orders: { webhooks: true, reconcile: true, cancel: false },
    catalog: { sync: true, webhooks: true },
    inventory: { read: true, webhooks: true, write: true },
    locations: false,
    fulfillment: { push: false },
    abandonedCarts: false,
    gdpr: false,
  })

  constructor(
    private readonly connections: ConnectionsService,
    private readonly crypto: CredentialsCryptoService,
    private readonly config: ConfigService,
  ) {}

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
    const rawUrl = String(input.externalAccountId ?? input.credentials?.siteUrl ?? '').trim()
    const siteUrl = assertSafePublicHttpsUrl(rawUrl, {
      allowPrivateInDev: this.config.get<string>('NODE_ENV') === 'development',
      nodeEnv: this.config.get<string>('NODE_ENV') ?? process.env.NODE_ENV,
    })
    const consumerKey = String(input.credentials?.consumerKey ?? '').trim()
    const consumerSecret = String(input.credentials?.consumerSecret ?? '').trim()
    if (!consumerKey || !consumerSecret) {
      throw new BadRequestException(apiMessage('apps.wooCredsRequired'))
    }

    await this.testApi(siteUrl, consumerKey, consumerSecret)

    const webhookSecret = randomBytes(24).toString('hex')
    const externalAccountId = siteUrl.toLowerCase()
    const connection = await this.connections.createPending({
      tenantId: input.tenantId,
      provider: this.key,
      name: input.name?.trim() || siteUrl,
      externalAccountId,
      credentials: { siteUrl, consumerKey, consumerSecret, webhookSecret },
      status: 'CONNECTED',
    })

    await this.registerWebhooks(connection)
    return { connection }
  }

  /**
   * Déconnexion : supprime les webhooks After Lead créés sur la boutique
   * (ceux dont l’URL contient l’id de connexion). Best-effort comme
   * registerWebhooks ; jamais d’appel réseau en Jest / NODE_ENV=test.
   */
  async disconnect(connection: AppConnection): Promise<void> {
    if (Boolean(process.env.JEST_WORKER_ID) || process.env.NODE_ENV === 'test') return
    let creds: WooCredentials
    try {
      creds = this.crypto.decryptJson<WooCredentials>(connection.credentialsEnc)
    } catch {
      return
    }
    if (!creds.siteUrl || !creds.consumerKey || !creds.consumerSecret) return
    const headers = {
      'Content-Type': 'application/json',
      Authorization: this.basicAuth(creds.consumerKey, creds.consumerSecret),
    }
    try {
      const res = await fetch(`${creds.siteUrl}/wp-json/wc/v3/webhooks?per_page=100`, { headers })
      if (!res.ok) return
      const hooks = (await res.json()) as Array<{ id?: number; delivery_url?: string }>
      for (const hook of hooks) {
        if (!hook.id || !hook.delivery_url?.includes(`/webhooks/woocommerce/${connection.id}`)) continue
        await fetch(`${creds.siteUrl}/wp-json/wc/v3/webhooks/${hook.id}?force=true`, {
          method: 'DELETE',
          headers,
        }).catch(() => undefined)
      }
    } catch {
      /* best-effort : la déconnexion locale continue */
    }
  }

  verifyWebhook(rawBody: Buffer, headers: HeadersMap, connection: AppConnection): boolean {
    return verifyWooSignature(rawBody, headers, connection, this.crypto)
  }

  async resolveConnection(headers: HeadersMap, params: { connectionId?: string }): Promise<string | null> {
    if (params.connectionId) return params.connectionId
    const source = headerValue(headers, 'x-wc-webhook-source').replace(/\/$/, '').toLowerCase()
    if (!source) return null
    const row = await this.connections.findByProviderAccount(this.key, source)
    return row?.id ?? null
  }

  getEventMeta(headers: HeadersMap): WebhookEventMeta {
    return {
      eventId: headerValue(headers, 'x-wc-webhook-delivery-id'),
      topic: headerValue(headers, 'x-wc-webhook-topic') || 'order.updated',
    }
  }

  normalizeOrder(payload: unknown): NormalizedOrder {
    return mapWooOrder(payload)
  }

  async registerWebhooks(connection: AppConnection): Promise<void> {
    const guard = getExternalWebhookMutationBlockReason(this.publicApiUrl())
    if (guard) {
      this.logger.log(guard)
      return
    }
    const creds = this.crypto.decryptJson<WooCredentials>(connection.credentialsEnc)
    const deliveryUrl = `${this.publicApiUrl()}/webhooks/woocommerce/${connection.id}`
    const topics = [
      'order.created',
      'order.updated',
      'order.deleted',
      'product.created',
      'product.updated',
      'product.deleted',
    ]
    for (const topic of topics) {
      await fetch(`${creds.siteUrl}/wp-json/wc/v3/webhooks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: this.basicAuth(creds.consumerKey, creds.consumerSecret),
        },
        body: JSON.stringify({
          name: `After Lead ${topic}`,
          topic,
          delivery_url: deliveryUrl,
          secret: creds.webhookSecret,
          status: 'active',
        }),
      }).catch(() => undefined)
    }
  }

  async fetchCatalog(connection: AppConnection): Promise<NormalizedCatalogProduct[]> {
    return wooFetchCatalog({ connection, crypto: this.crypto })
  }

  async fetchLocations(connection: AppConnection): Promise<ExternalLocation[]> {
    return [wooDefaultLocation(connection)]
  }

  async fetchInventoryAvailable(
    connection: AppConnection,
    inventoryItemId: string,
    _externalLocationId?: string | null,
  ): Promise<number | null> {
    return wooFetchInventoryAvailable({ connection, crypto: this.crypto, inventoryItemId })
  }

  async fetchInventoryByLocation(
    connection: AppConnection,
    inventoryItemId: string,
  ): Promise<Map<string, number>> {
    const qty = await this.fetchInventoryAvailable(connection, inventoryItemId)
    const out = new Map<string, number>()
    if (qty != null) out.set(WOO_DEFAULT_LOCATION_ID, qty)
    return out
  }

  async writeInventoryLevel(
    connection: AppConnection,
    args: {
      inventoryItemId: string
      externalLocationId: string
      quantity: number
      externalProductId?: string | null
      externalVariantId?: string | null
    },
  ): Promise<void> {
    await wooSetStockQuantity({
      connection,
      crypto: this.crypto,
      inventoryItemId: args.inventoryItemId,
      externalProductId: args.externalProductId,
      quantity: args.quantity,
    })
  }

  async fetchOrdersSince(connection: AppConnection, since: Date): Promise<NormalizedOrder[]> {
    const creds = this.crypto.decryptJson<WooCredentials>(connection.credentialsEnc)
    const url =
      `${creds.siteUrl}/wp-json/wc/v3/orders` +
      `?modified_after=${encodeURIComponent(since.toISOString())}&per_page=50`
    const res = await fetch(url, {
      headers: { Authorization: this.basicAuth(creds.consumerKey, creds.consumerSecret) },
    })
    if (res.status === 401 || res.status === 403) {
      throw new ProviderAuthError(`WooCommerce ${res.status}`, res.status)
    }
    if (!res.ok) return []
    const json = (await res.json()) as unknown[]
    return (Array.isArray(json) ? json : []).map((order) => mapWooOrder(order))
  }

  private async testApi(siteUrl: string, key: string, secret: string) {
    const res = await fetch(`${siteUrl}/wp-json/wc/v3/system_status`, {
      headers: { Authorization: this.basicAuth(key, secret) },
    })
    if (!res.ok) {
      const products = await fetch(`${siteUrl}/wp-json/wc/v3/products?per_page=1`, {
        headers: { Authorization: this.basicAuth(key, secret) },
      })
      if (!products.ok) throw new BadRequestException(apiMessage('apps.wooValidateFailed'))
    }
  }

  private basicAuth(key: string, secret: string) {
    return `Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`
  }

  private publicApiUrl() {
    return (
      // Prefer ConfigService (loaded from .env); avoid raw process.env shell overrides.
      this.config.get<string>('PUBLIC_API_URL')?.replace(/\/$/, '') ||
      this.config.get<string>('BACKEND_PUBLIC_URL')?.replace(/\/$/, '') ||
      'http://localhost:5001'
    )
  }
}
