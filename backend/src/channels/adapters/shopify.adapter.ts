import { BadGatewayException, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import * as crypto from 'crypto'

import { AppSettingsService } from '../../app-settings/app-settings.service'
import {
  isHttpsPublicBackendUrl,
  resolveBackendPublicUrl,
} from '../../common/backend-public-url'
import { MANDATORY_SHOPIFY_GDPR_WEBHOOKS } from '../../shopify/shopify-mandatory-webhooks'
import { verifyShopifyWebhookHmac } from '../../shopify/shopify-webhook-hmac'
import {
  BaseChannelAdapter,
  type ChannelCatalogVariant,
  type ChannelIntegrationForAdapter,
  type ChannelOAuthCallbackParams,
  type ChannelOAuthUrlParams,
  type ChannelWebhookRegistrationResult,
  type NormalizedOrder,
} from '../base-channel.adapter'
import type {
  ChannelApiClient,
  ChannelApiEnvelope,
  ChannelOAuthCallbackResult,
} from '../channel-api.types'

const FETCH_TIMEOUT_MS = 25_000

/** Topics Shopify → chemin public ERP (suffixe après BACKEND_PUBLIC_URL). */
export const SHOPIFY_WEBHOOK_ROUTES = [
  { topic: 'orders/create', path: '/webhooks/shopify' },
  { topic: 'orders/updated', path: '/webhooks/shopify' },
  { topic: 'orders/cancelled', path: '/webhooks/shopify' },
  { topic: 'orders/fulfilled', path: '/webhooks/shopify' },
  { topic: 'customers/data_request', path: '/shopify/webhooks/customers/data_request' },
  { topic: 'customers/redact', path: '/shopify/webhooks/customers/redact' },
  { topic: 'shop/redact', path: '/shopify/webhooks/shop/redact' },
  { topic: 'app/uninstalled', path: '/shopify/webhooks/app/uninstalled' },
] as const

/** @deprecated Utiliser `SHOPIFY_WEBHOOK_ROUTES`. */
export const REQUIRED_SHOPIFY_WEBHOOK_TOPICS = SHOPIFY_WEBHOOK_ROUTES.map(
  (r) => r.topic,
) as unknown as readonly [
  'orders/create',
  'orders/updated',
  'orders/cancelled',
  'orders/fulfilled',
  'customers/data_request',
  'customers/redact',
  'shop/redact',
  'app/uninstalled',
]

export type ShopifyWebhookRecord = {
  id: number
  address: string
  topic: string
  format: string
  created_at?: string
  updated_at?: string
  fields?: string[]
}

function isWebhookAlreadyExists(status: number, text: string): boolean {
  if (status === 409) return true
  if (status === 422) {
    const t = text.toLowerCase()
    return (
      t.includes('already') ||
      t.includes('duplicate') ||
      t.includes('has already been taken')
    )
  }
  return false
}

function normalizeWebhookAddress(a: string): string {
  const t = a.trim()
  try {
    const u = new URL(t.startsWith('http') ? t : `https://${t}`)
    const path = u.pathname.replace(/\/$/, '') || ''
    return `${u.protocol}//${u.host.toLowerCase()}${path}`.toLowerCase()
  } catch {
    return t.toLowerCase().replace(/\/$/, '')
  }
}

class ShopifyRestApiClient implements ChannelApiClient {
  constructor(
    private readonly config: ConfigService,
    private readonly apiVersion: string,
    private readonly integration: ChannelIntegrationForAdapter,
    private readonly hostCache: Map<string, string>,
  ) {}

  private cacheKey(): string {
    const h = crypto
      .createHash('sha256')
      .update(this.integration.accessToken ?? '')
      .digest('hex')
    return `${this.integration.shopDomain ?? ''}|${h.slice(0, 20)}`
  }

  private normalizeShopHost(): string {
    const raw = this.integration.shopDomain?.trim() ?? ''
    let s = raw.toLowerCase().replace(/^https?:\/\//, '')
    s = s.split('/')[0] ?? s
    if (!s.endsWith('.myshopify.com') && !s.includes('.')) {
      s = `${s}.myshopify.com`
    }
    if (!s.endsWith('.myshopify.com')) {
      throw new Error('Shop domain must end with .myshopify.com for Admin API calls.')
    }
    return s
  }

  private async resolveEffectiveHost(): Promise<string> {
    const key = this.cacheKey()
    const cached = this.hostCache.get(key)
    if (cached) return cached
    const shop = this.normalizeShopHost()
    const token = this.integration.accessToken?.trim() ?? ''
    if (!token) throw new Error('Missing Shopify access token')
    const url = `https://${shop}/admin/api/${this.apiVersion}/shop.json`
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Shopify-Access-Token': token,
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    const text = await res.text()
    if (!res.ok) {
      throw new Error(`Shopify shop.json ${res.status}: ${text.slice(0, 280)}`)
    }
    let parsed: { shop?: { myshopify_domain?: string } }
    try {
      parsed = JSON.parse(text) as { shop?: { myshopify_domain?: string } }
    } catch {
      throw new Error('Invalid shop.json response')
    }
    const canonical = (parsed.shop?.myshopify_domain || shop).toLowerCase()
    this.hostCache.set(key, canonical)
    return canonical
  }

  private async buildUrl(pathInput: string, params?: Record<string, unknown>): Promise<URL> {
    const host = await this.resolveEffectiveHost()
    const path = pathInput.startsWith('/') ? pathInput : `/${pathInput}`
    const url = new URL(`https://${host}/admin/api/${this.apiVersion}${path}`)
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v == null) continue
        url.searchParams.set(k, String(v))
      }
    }
    return url
  }

  async get(path: string, params?: Record<string, unknown>): Promise<ChannelApiEnvelope> {
    const url = await this.buildUrl(path, params)
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Shopify-Access-Token': this.integration.accessToken?.trim() ?? '',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    const text = await res.text()
    let json: unknown = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    return {
      status: res.status,
      json,
      text,
      headerLink: res.headers.get('Link'),
      headerShopApiCallLimit: res.headers.get('X-Shopify-Shop-Api-Call-Limit'),
    }
  }

  async post(path: string, body: unknown): Promise<ChannelApiEnvelope> {
    const url = await this.buildUrl(path, undefined)
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': this.integration.accessToken?.trim() ?? '',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    const text = await res.text()
    let json: unknown = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    return {
      status: res.status,
      json,
      text,
      headerLink: res.headers.get('Link'),
      headerShopApiCallLimit: res.headers.get('X-Shopify-Shop-Api-Call-Limit'),
    }
  }
}

@Injectable()
export class ShopifyAdapter extends BaseChannelAdapter {
  readonly type = 'SHOPIFY' as const

  private readonly logger = new Logger(ShopifyAdapter.name)
  private readonly shopHostCache = new Map<string, string>()

  constructor(
    private readonly config: ConfigService,
    private readonly appSettings: AppSettingsService,
  ) {
    super()
  }

  private get apiVersion(): string {
    return (
      this.config.get<string>('SHOPIFY_API_VERSION')?.trim() || '2026-04'
    ).replace(/^['"]|['"]$/g, '')
  }

  private get oauthScopes(): string {
    return (
      this.config.get<string>('SHOPIFY_SCOPES')?.trim() ||
      'read_orders,write_orders,read_products,read_inventory,read_all_orders,write_webhooks'
    )
  }

  private normalizeShopDomain(input: string): string {
    let s = input.trim().toLowerCase().replace(/^https?:\/\//, '')
    s = s.split('/')[0] ?? s
    if (!s.endsWith('.myshopify.com') && !s.includes('.')) {
      s = `${s}.myshopify.com`
    }
    if (!s.endsWith('.myshopify.com')) {
      throw new Error(
        'Shop domain must end with .myshopify.com for Admin API calls.',
      )
    }
    return s
  }

  private normalizeShopDomainForWebhooks(input: string): string {
    let s = input.trim().toLowerCase().replace(/^https?:\/\//, '')
    s = (s.split('/')[0] ?? s).trim()
    if (!s.endsWith('.myshopify.com')) {
      if (!s.includes('.')) s = `${s}.myshopify.com`
    }
    return s
  }

  private async getResolvedOAuthClientId(tenantId: string): Promise<string | undefined> {
    const stored = await this.appSettings.getShopifyOAuthStored(tenantId)
    if (stored.clientId) return stored.clientId
    return this.config.get<string>('SHOPIFY_CLIENT_ID')?.trim()
  }

  private async getResolvedOAuthClientSecret(tenantId: string): Promise<string | undefined> {
    const stored = await this.appSettings.getShopifyOAuthStored(tenantId)
    if (stored.clientSecret) return stored.clientSecret
    return this.config.get<string>('SHOPIFY_CLIENT_SECRET')?.trim()
  }

  private toIsoDate(v: unknown): Date | null {
    if (typeof v !== 'string' || !v.trim()) return null
    const d = new Date(v)
    return Number.isNaN(d.getTime()) ? null : d
  }

  private toNumber(v: unknown): number {
    const n = Number(String(v ?? '').replace(',', '.'))
    return Number.isFinite(n) ? n : 0
  }

  private orderStatusFromPayload(payload: Record<string, unknown>): NormalizedOrder['status'] {
    const refunds = payload.refunds
    const financial =
      typeof payload.financial_status === 'string'
        ? payload.financial_status.trim().toLowerCase()
        : ''
    if (Array.isArray(refunds) && refunds.length > 0 && financial === 'refunded') {
      return 'RETURNED'
    }
    if (payload.cancelled_at != null) return 'CANCELLED'
    if (payload.closed_at != null) return 'SHIPPED'
    return 'OPEN'
  }

  normalizeOrder(orderPayload: Record<string, unknown>): NormalizedOrder {
    const customer =
      typeof orderPayload.customer === 'object' && orderPayload.customer
        ? (orderPayload.customer as Record<string, unknown>)
        : null
    const shippingAddress =
      typeof orderPayload.shipping_address === 'object' &&
      orderPayload.shipping_address
        ? (orderPayload.shipping_address as Record<string, unknown>)
        : null
    const lineItemsRaw = Array.isArray(orderPayload.line_items)
      ? orderPayload.line_items
      : []
    const first = typeof customer?.first_name === 'string' ? customer.first_name.trim() : ''
    const last = typeof customer?.last_name === 'string' ? customer.last_name.trim() : ''
    const fullName = `${first} ${last}`.trim()
    const shippingFirst =
      typeof shippingAddress?.first_name === 'string'
        ? shippingAddress.first_name.trim()
        : ''
    const shippingLast =
      typeof shippingAddress?.last_name === 'string'
        ? shippingAddress.last_name.trim()
        : ''
    const fallbackName = `${shippingFirst} ${shippingLast}`.trim()

    return {
      sourceOrderId: String(orderPayload.id ?? ''),
      sourceOrderNumber:
        typeof orderPayload.name === 'string' ? orderPayload.name : null,
      status: this.orderStatusFromPayload(orderPayload),
      fulfillmentStatus:
        typeof orderPayload.fulfillment_status === 'string'
          ? orderPayload.fulfillment_status
          : null,
      financialStatus:
        typeof orderPayload.financial_status === 'string'
          ? orderPayload.financial_status
          : null,
      customerName: fullName || fallbackName || null,
      customerPhone:
        typeof shippingAddress?.phone === 'string' ? shippingAddress.phone : null,
      customerEmail:
        typeof orderPayload.email === 'string'
          ? orderPayload.email
          : typeof customer?.email === 'string'
            ? customer.email
            : null,
      shippingAddress,
      totalPrice: this.toNumber(orderPayload.total_price),
      currency:
        typeof orderPayload.currency === 'string' && orderPayload.currency.trim()
          ? orderPayload.currency
          : 'TND',
      lineItems: lineItemsRaw.map((item) => {
        const row = (item || {}) as Record<string, unknown>
        const variantIdRaw = row.variant_id
        const sourceVariantId =
          variantIdRaw != null && `${variantIdRaw}`.trim() !== ''
            ? String(variantIdRaw)
            : undefined
        const productIdRaw = row.product_id
        const sourceProductId =
          productIdRaw != null && `${productIdRaw}`.trim() !== ''
            ? String(productIdRaw)
            : undefined
        return {
          channelType: this.type,
          sourceVariantId,
          sourceProductId,
          channelSku: typeof row.sku === 'string' && row.sku.trim() ? row.sku : null,
          name: typeof row.title === 'string' ? row.title : 'Untitled',
          quantity: Number.isFinite(Number(row.quantity)) ? Number(row.quantity) : 0,
          price:
            row.price == null || row.price === '' ? null : this.toNumber(row.price),
        }
      }),
      rawPayload: orderPayload,
      sourceCreatedAt: this.toIsoDate(orderPayload.created_at),
      sourceUpdatedAt: this.toIsoDate(orderPayload.updated_at),
      sourceCancelledAt: this.toIsoDate(orderPayload.cancelled_at),
      sourceClosedAt: this.toIsoDate(orderPayload.closed_at),
    }
  }

  async fetchOrders(
    integration: ChannelIntegrationForAdapter,
    params?: Record<string, string | number | boolean | null | undefined>,
  ): Promise<Record<string, unknown>[]> {
    const token = integration.accessToken?.trim()
    const shop = integration.shopDomain?.trim()
    if (!token || !shop) return []
    const client = this.getApiClient(integration)
    const q = params ? { ...params } : {}
    const env = await client.get('/orders.json', q)
    if (!env.json || typeof env.json !== 'object') return []
    const orders = (env.json as { orders?: unknown }).orders
    return Array.isArray(orders) ? (orders as Record<string, unknown>[]) : []
  }

  async fetchOne(
    integration: ChannelIntegrationForAdapter,
    sourceOrderId: string,
  ): Promise<Record<string, unknown> | null> {
    const token = integration.accessToken?.trim()
    if (!token) return null
    const client = this.getApiClient(integration)
    const env = await client.get(`/orders/${encodeURIComponent(sourceOrderId)}.json`)
    if (env.status === 404) return null
    if (!env.json || typeof env.json !== 'object') return null
    const order = (env.json as { order?: unknown }).order
    if (!order || typeof order !== 'object') return null
    return order as Record<string, unknown>
  }

  verifyWebhookSignature(
    payload: Record<string, unknown>,
    headers: Record<string, string | string[] | undefined>,
    integration?: { webhookSecret?: string | null } | null,
    rawBody?: string | Buffer,
  ): boolean {
    const headerValue = headers['x-shopify-hmac-sha256']
    const provided = Array.isArray(headerValue) ? headerValue[0] : headerValue
    const secret =
      this.config.get<string>('SHOPIFY_CLIENT_SECRET')?.trim() ||
      this.config.get<string>('SHOPIFY_WEBHOOK_SECRET')?.trim() ||
      integration?.webhookSecret?.trim()
    if (!secret) return false
    const body =
      rawBody != null
        ? typeof rawBody === 'string'
          ? rawBody
          : rawBody.toString('utf8')
        : JSON.stringify(payload)
    return verifyShopifyWebhookHmac(body, provided, secret)
  }

  getOAuthUrl(params: ChannelOAuthUrlParams): string {
    const shopRaw = params.shopDomain?.trim()
    if (!shopRaw) {
      throw new Error('shopDomain is required for Shopify OAuth URL')
    }
    const shop = this.normalizeShopDomain(shopRaw)
    const clientId =
      params.clientId?.trim() || this.config.get<string>('SHOPIFY_CLIENT_ID')?.trim()
    if (!clientId) {
      throw new Error(
        'OAuth client_id manquant : transmettez `clientId` dans les paramètres ou définissez SHOPIFY_CLIENT_ID.',
      )
    }
    const qp = new URLSearchParams({
      client_id: clientId,
      scope: this.oauthScopes,
      redirect_uri: params.redirectUri,
      state: params.state,
    })
    return `https://${shop}/admin/oauth/authorize?${qp.toString()}`
  }

  async handleOAuthCallback(params: ChannelOAuthCallbackParams): Promise<ChannelOAuthCallbackResult> {
    const shopRaw = params.channelParams?.shop?.trim()
    if (!shopRaw) {
      throw new BadGatewayException('Paramètre shop manquant pour OAuth Shopify')
    }
    const normalized = this.normalizeShopDomain(shopRaw)
    const { clientId, clientSecret } = await this.getOAuthClientConfiguredOrThrow(params.tenantId)
    const url = `https://${normalized}/admin/oauth/access_token`
    const body = JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code: params.code,
    })
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    const text = await res.text()
    if (!res.ok) {
      this.logger.warn(`Shopify token exchange ${res.status}: ${text.slice(0, 400)}`)
      throw new BadGatewayException(
        `Échange de jeton Shopify refusé (${res.status}). Vérifiez le code et les identifiants d’app.`,
      )
    }
    let parsed: { access_token?: string; scope?: string }
    try {
      parsed = JSON.parse(text) as { access_token?: string; scope?: string }
    } catch {
      throw new BadGatewayException('Réponse jeton Shopify invalide')
    }
    const access_token = parsed.access_token
    if (!access_token) {
      throw new BadGatewayException('Jeton d’accès absent dans la réponse Shopify')
    }
    return {
      accessToken: access_token,
      shopDomain: normalized,
      scopes: parsed.scope ?? '',
    }
  }

  private async getOAuthClientConfiguredOrThrow(
    tenantId: string,
  ): Promise<{ clientId: string; clientSecret: string }> {
    const clientId = await this.getResolvedOAuthClientId(tenantId)
    const clientSecret = await this.getResolvedOAuthClientSecret(tenantId)
    if (!clientId || !clientSecret) {
      throw new BadGatewayException(
        'La connexion Shopify n’est pas disponible : identifiants OAuth manquants pour ce tenant.',
      )
    }
    return { clientId, clientSecret }
  }

  getApiClient(integration: ChannelIntegrationForAdapter): ChannelApiClient {
    return new ShopifyRestApiClient(this.config, this.apiVersion, integration, this.shopHostCache)
  }

  verifyRequest(headers: Record<string, string>, body: unknown): boolean {
    const h = headers['x-shopify-hmac-sha256'] ?? headers['X-Shopify-Hmac-Sha256']
    if (!h) return false
    const secret = this.config.get<string>('SHOPIFY_WEBHOOK_SECRET')?.trim()
    if (!secret) return false
    const raw =
      typeof body === 'string' ? body : body != null ? JSON.stringify(body) : ''
    const digest = crypto.createHmac('sha256', secret).update(raw, 'utf8').digest('base64')
    try {
      return crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(h))
    } catch {
      return false
    }
  }

  async registerMandatoryComplianceWebhooks(
    integration: ChannelIntegrationForAdapter,
    backendPublicUrl?: string,
  ): Promise<ChannelWebhookRegistrationResult> {
    const base = (backendPublicUrl?.trim() || resolveBackendPublicUrl(this.config)).replace(
      /\/$/,
      '',
    )
    if (!isHttpsPublicBackendUrl(base)) {
      this.logger.warn(
        `[WEBHOOK-REG] BACKEND_URL / BACKEND_PUBLIC_URL not set or not HTTPS — skipping mandatory GDPR webhook registration.`,
      )
      return { registered: [], skipped: [], failed: ['BACKEND_NOT_HTTPS'] }
    }

    const topics = MANDATORY_SHOPIFY_GDPR_WEBHOOKS.map(({ topic, path }) => ({
      topic,
      address: `${base}${path}`,
    }))
    return this.ensureWebhooksRegistered(integration, topics)
  }

  async registerWebhooks(params: {
    integration: ChannelIntegrationForAdapter
    backendPublicUrl: string
    webhookSecret: string
  }): Promise<ChannelWebhookRegistrationResult> {
    const base = params.backendPublicUrl.trim().replace(/\/$/, '')
    if (!isHttpsPublicBackendUrl(base)) {
      this.logger.warn(
        `[WEBHOOK-REG] BACKEND_URL / BACKEND_PUBLIC_URL not set or not HTTPS — skipping webhook registration.`,
      )
      return { registered: [], skipped: [], failed: ['BACKEND_NOT_HTTPS'] }
    }

    const token = params.integration.accessToken?.trim()
    const shopRaw = params.integration.shopDomain?.trim()
    if (!token || !shopRaw) {
      return { registered: [], skipped: [], failed: ['MISSING_TOKEN_OR_SHOP'] }
    }

    const topics = SHOPIFY_WEBHOOK_ROUTES.map(({ topic, path }) => ({
      topic,
      address: `${base}${path}`,
    }))
    void params.webhookSecret
    return this.ensureWebhooksRegistered(params.integration, topics)
  }

  private async ensureWebhooksRegistered(
    integration: ChannelIntegrationForAdapter,
    topics: ReadonlyArray<{ topic: string; address: string }>,
  ): Promise<ChannelWebhookRegistrationResult> {
    const registered: string[] = []
    const skipped: string[] = []
    const failed: string[] = []

    const token = integration.accessToken?.trim()
    const shopRaw = integration.shopDomain?.trim()
    if (!token || !shopRaw) {
      return { registered, skipped, failed: [...failed, 'MISSING_TOKEN_OR_SHOP'] }
    }

    const host = this.normalizeShopDomainForWebhooks(shopRaw)

    let existing: ShopifyWebhookRecord[] = []
    try {
      existing = (await this.getRegisteredWebhooks(integration)) as ShopifyWebhookRecord[]
    } catch (e) {
      this.logger.warn(
        `[WEBHOOK-REG] Failed to list webhooks for ${host}: ${e instanceof Error ? e.message : String(e)}`,
      )
      return { registered, skipped, failed: [...failed, 'LIST_FAILED'] }
    }

    for (const { topic, address: targetAddress } of topics) {
      const targetNorm = normalizeWebhookAddress(targetAddress)
      const ours = existing.filter(
        (w) => w.topic === topic && normalizeWebhookAddress(w.address) === targetNorm,
      )
      if (ours.length > 0) {
        this.logger.log(`[WEBHOOK-REG] Already exists ${topic} for ${host}`)
        skipped.push(topic)
        continue
      }
      const other = existing.find((w) => w.topic === topic)
      if (other) {
        this.logger.warn(
          `[WEBHOOK-REG] Topic ${topic} for ${host} points to a different address (${other.address}); skipping.`,
        )
        skipped.push(`${topic}:foreign_address`)
        continue
      }
      try {
        const url = `https://${host}/admin/api/${this.apiVersion}/webhooks.json`
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-Shopify-Access-Token': token,
          },
          body: JSON.stringify({
            webhook: {
              topic,
              address: targetAddress,
              format: 'json',
            },
          }),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        })
        const text = await res.text()
        if (!res.ok) {
          if (isWebhookAlreadyExists(res.status, text)) {
            this.logger.log(`[WEBHOOK-REG] Already exists ${topic} for ${host} (${res.status})`)
            skipped.push(topic)
            continue
          }
          throw new Error(`${res.status}: ${text.slice(0, 500)}`)
        }
        this.logger.log(`[WEBHOOK-REG] Registered ${topic} for ${host} → ${targetAddress}`)
        registered.push(topic)
        try {
          existing = (await this.getRegisteredWebhooks(integration)) as ShopifyWebhookRecord[]
        } catch {
          /* ignore */
        }
      } catch (e) {
        this.logger.warn(
          `[WEBHOOK-REG] Failed ${topic} for ${host}: ${e instanceof Error ? e.message : String(e)}`,
        )
        failed.push(topic)
      }
    }

    return { registered, skipped, failed }
  }

  async getRegisteredWebhooks(integration: ChannelIntegrationForAdapter): Promise<unknown[]> {
    const host = this.normalizeShopDomainForWebhooks(integration.shopDomain ?? '')
    const url = `https://${host}/admin/api/${this.apiVersion}/webhooks.json`
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Shopify-Access-Token': integration.accessToken?.trim() ?? '',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    const text = await res.text()
    if (!res.ok) {
      throw new Error(`GET webhooks ${res.status}: ${text.slice(0, 400)}`)
    }
    let parsed: { webhooks?: ShopifyWebhookRecord[] }
    try {
      parsed = JSON.parse(text) as { webhooks?: ShopifyWebhookRecord[] }
    } catch {
      throw new Error('Invalid JSON from webhooks.json')
    }
    return Array.isArray(parsed.webhooks) ? parsed.webhooks : []
  }

  async deleteWebhook(integration: ChannelIntegrationForAdapter, webhookId: string): Promise<void> {
    const host = this.normalizeShopDomainForWebhooks(integration.shopDomain ?? '')
    const id = Number.parseInt(webhookId, 10)
    if (!Number.isFinite(id)) throw new Error('Invalid webhook id')
    const url = `https://${host}/admin/api/${this.apiVersion}/webhooks/${id}.json`
    const res = await fetch(url, {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        'X-Shopify-Access-Token': integration.accessToken?.trim() ?? '',
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!res.ok && res.status !== 404) {
      const t = await res.text().catch(() => '')
      throw new Error(`DELETE webhook ${id} ${res.status}: ${t.slice(0, 400)}`)
    }
  }

  private parseNextPageInfo(linkHeader: string | null): string | null {
    if (!linkHeader) return null
    for (const part of linkHeader.split(',')) {
      const section = part.trim()
      if (!/rel="next"/.test(section)) continue
      const urlMatch = section.match(/<([^>]+)>/)
      const href = urlMatch?.[1]
      if (!href) continue
      try {
        const uh = new URL(href)
        return uh.searchParams.get('page_info')
      } catch {
        return null
      }
    }
    return null
  }

  override async syncProducts(args: {
    shopDomain?: string | null
    accessToken?: string | null
  }): Promise<ChannelCatalogVariant[]> {
    const shopDomainRaw = args.shopDomain?.trim()
    const tokenRaw = args.accessToken?.trim()
    if (!shopDomainRaw || !tokenRaw) return []
    const shopDomain = this.normalizeShopDomain(shopDomainRaw)
    const out: ChannelCatalogVariant[] = []
    let pageInfo: string | null = null
    const MAX_PAGES = 40

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const u = new URL(
        `https://${shopDomain}/admin/api/${this.apiVersion}/products.json`,
      )
      if (pageInfo) {
        u.searchParams.set('limit', '250')
        u.searchParams.set('page_info', pageInfo)
      } else {
        u.searchParams.set('limit', '250')
        u.searchParams.set('status', 'active')
      }

      const res = await fetch(u.toString(), {
        headers: {
          'X-Shopify-Access-Token': tokenRaw,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(30_000),
      })
      const text = await res.text().catch(() => '')
      if (!res.ok) {
        throw new Error(
          `Shopify syncProducts failed (${res.status}): ${text.slice(0, 400)}`,
        )
      }
      let payload: {
        products?: Array<{
          id?: unknown
          title?: string
          variants?: Array<{
            id?: unknown
            sku?: string | null
            title?: string | null
            price?: unknown
            inventory_quantity?: unknown
          }>
        }>
      }
      try {
        payload = text ? (JSON.parse(text) as typeof payload) : {}
      } catch {
        throw new Error('Shopify syncProducts: invalid JSON')
      }
      const products = Array.isArray(payload.products) ? payload.products : []
      for (const product of products) {
        const pid = product.id != null ? String(product.id) : ''
        const pTitle = (product.title || '').trim()
        const variants = Array.isArray(product.variants) ? product.variants : []
        for (const v of variants) {
          if (v.id == null) continue
          const sourceVariantId = String(v.id)
          const vt = (v.title || '').trim()
          const variantSuffix =
            vt && vt !== 'Default Title' ? ` - ${vt}` : ''
          const name = `${pTitle}${variantSuffix}`.trim() || sourceVariantId
          let price: number | null = null
          const pr = v.price
          if (pr != null && `${pr}`.trim() !== '') {
            const n =
              typeof pr === 'number'
                ? pr
                : Number.parseFloat(String(pr).replace(',', '.'))
            if (Number.isFinite(n)) price = n
          }
          let inventoryQuantity: number | null = null
          const iq = v.inventory_quantity
          if (iq != null && `${iq}`.trim() !== '') {
            const n = typeof iq === 'number' ? iq : Number.parseInt(String(iq), 10)
            if (Number.isFinite(n)) inventoryQuantity = Math.max(0, Math.trunc(n))
          }
          out.push({
            sourceVariantId,
            sourceProductId: pid || null,
            channelSku: typeof v.sku === 'string' && v.sku.trim() ? v.sku : null,
            name,
            price,
            inventoryQuantity,
          })
        }
      }

      const nextPi = this.parseNextPageInfo(res.headers.get('link'))
      if (!nextPi || nextPi === pageInfo) break
      pageInfo = nextPi
    }

    return out
  }

  async handleWebhook(args: {
    payload: Record<string, unknown>
    headers: Record<string, string | string[] | undefined>
  }): Promise<{ integrationId?: string; order: Record<string, unknown> } | null> {
    const payload = args.payload
    if (payload.order && typeof payload.order === 'object') {
      return { order: payload.order as Record<string, unknown> }
    }
    return { order: payload }
  }
}
