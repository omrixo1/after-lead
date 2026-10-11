import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common'
import * as crypto from 'crypto'

import {
  isHttpsPublicBackendUrl,
} from '../../common/backend-public-url'
import {
  BaseChannelAdapter,
  type ChannelCatalogVariant,
  type ChannelIntegrationForAdapter,
  type ChannelOAuthCallbackParams,
  type ChannelOAuthUrlParams,
  type NormalizedOrder,
} from '../base-channel.adapter'
import type {
  ChannelApiClient,
  ChannelApiEnvelope,
  ChannelOAuthCallbackResult,
  ChannelWebhookRegistrationResult,
} from '../channel-api.types'

import {
  headerFirst,
  normalizeWooCommerceSiteUrl,
  wooCommerceSiteUrlsMatch,
} from './woocommerce.util'

const FETCH_TIMEOUT_MS = 25_000
const WOOCOMMERCE_API_PREFIX = '/wp-json/wc/v3'

const WEBHOOK_TOPICS = ['order.created', 'order.updated', 'order.deleted'] as const

export type WooCommerceWebhookRecord = {
  id: number
  name: string
  topic: string
  delivery_url: string
  status: string
}

function metaValue(
  meta: unknown,
  key: string,
): string | null {
  if (!Array.isArray(meta)) return null
  for (const entry of meta) {
    if (!entry || typeof entry !== 'object') continue
    const row = entry as Record<string, unknown>
    if (row.key === key && row.value != null) {
      return String(row.value).trim() || null
    }
  }
  return null
}

function toNumber(v: unknown): number {
  const n = Number.parseFloat(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

function billingShippingBlock(
  order: Record<string, unknown>,
  field: 'billing' | 'shipping',
): Record<string, unknown> | null {
  const block = order[field]
  return block && typeof block === 'object' ? (block as Record<string, unknown>) : null
}

export function mapWooCommerceStatusToErp(
  status: string | null | undefined,
): NormalizedOrder['status'] {
  const s = (status ?? '').trim().toLowerCase()
  switch (s) {
    case 'pending':
    case 'on-hold':
      return 'OPEN'
    case 'processing':
      return 'CONFIRMED'
    case 'completed':
      return 'SHIPPED'
    case 'cancelled':
    case 'failed':
      return 'CANCELLED'
    case 'refunded':
      return 'RETURNED'
    default:
      return 'OPEN'
  }
}

class WooCommerceRestApiClient implements ChannelApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly consumerKey: string,
    private readonly consumerSecret: string,
  ) {}

  private authHeader(): string {
    const token = Buffer.from(`${this.consumerKey}:${this.consumerSecret}`, 'utf8').toString(
      'base64',
    )
    return `Basic ${token}`
  }

  async request(
    method: string,
    path: string,
    options?: { params?: Record<string, unknown>; body?: unknown },
  ): Promise<ChannelApiEnvelope & { totalPages: number | null }> {
    const p = path.startsWith('/') ? path : `/${path}`
    const url = new URL(`${this.baseUrl}${WOOCOMMERCE_API_PREFIX}${p}`)
    if (options?.params) {
      for (const [k, v] of Object.entries(options.params)) {
        if (v == null || v === '') continue
        url.searchParams.set(k, String(v))
      }
    }
    const res = await fetch(url.toString(), {
      method,
      headers: {
        Accept: 'application/json',
        Authorization: this.authHeader(),
        ...(options?.body != null
          ? { 'Content-Type': 'application/json' }
          : {}),
      },
      body: options?.body != null ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    const text = await res.text()
    let json: unknown = null
    if (text.trim()) {
      try {
        json = JSON.parse(text) as unknown
      } catch {
        json = null
      }
    }
    const totalPagesRaw = res.headers.get('X-WP-TotalPages') ?? res.headers.get('x-wp-totalpages')
    const totalPages = totalPagesRaw ? Number.parseInt(totalPagesRaw, 10) : null
    return {
      status: res.status,
      json,
      text,
      headerLink: res.headers.get('link'),
      headerShopApiCallLimit: null,
      totalPages: Number.isFinite(totalPages) ? totalPages : null,
    }
  }

  async get(path: string, params?: Record<string, unknown>): Promise<ChannelApiEnvelope> {
    const env = await this.request('GET', path, { params })
    return env
  }

  async post(path: string, body: unknown): Promise<ChannelApiEnvelope> {
    return this.request('POST', path, { body })
  }

  async delete(path: string, params?: Record<string, unknown>): Promise<ChannelApiEnvelope> {
    return this.request('DELETE', path, { params })
  }
}

@Injectable()
export class WoocommerceAdapter extends BaseChannelAdapter {
  readonly type = 'WOOCOMMERCE' as const

  private readonly logger = new Logger(WoocommerceAdapter.name)

  private clientFor(integration: ChannelIntegrationForAdapter): WooCommerceRestApiClient {
    const key = integration.apiKey?.trim()
    const secret = integration.apiSecret?.trim()
    const site = integration.shopDomain?.trim()
    if (!key || !secret || !site) {
      throw new BadRequestException('WooCommerce credentials or site URL missing')
    }
    const baseUrl = normalizeWooCommerceSiteUrl(site)
    return new WooCommerceRestApiClient(baseUrl, key, secret)
  }

  normalizeOrder(orderPayload: Record<string, unknown>): NormalizedOrder {
    const billing = billingShippingBlock(orderPayload, 'billing')
    const shipping = billingShippingBlock(orderPayload, 'shipping') ?? billing
    const first = typeof billing?.first_name === 'string' ? billing.first_name.trim() : ''
    const last = typeof billing?.last_name === 'string' ? billing.last_name.trim() : ''
    const customerName = `${first} ${last}`.trim() || null

    const lineItemsRaw = Array.isArray(orderPayload.line_items) ? orderPayload.line_items : []
    const lineItems = lineItemsRaw.map((item) => {
      const row = item as Record<string, unknown>
      const variationId = row.variation_id
      const productId = row.product_id
      const sourceVariantId =
        variationId != null && Number(variationId) > 0
          ? String(variationId)
          : productId != null
            ? String(productId)
            : undefined
      const sourceProductId =
        productId != null && `${productId}`.trim() !== '' ? String(productId) : undefined
      return {
        channelType: this.type,
        sourceVariantId,
        sourceProductId,
        channelSku: typeof row.sku === 'string' && row.sku.trim() ? row.sku.trim() : null,
        name: typeof row.name === 'string' ? row.name : 'Article',
        quantity: Number.isFinite(Number(row.quantity)) ? Number(row.quantity) : 0,
        price: row.price == null || row.price === '' ? null : toNumber(row.price),
      }
    })

    const shippingAddress = shipping
      ? {
          address1: shipping.address_1 ?? '',
          address2: shipping.address_2 ?? '',
          city: shipping.city ?? '',
          zip: shipping.postcode ?? '',
          country: shipping.country ?? '',
          phone: shipping.phone ?? billing?.phone ?? '',
          name: customerName,
        }
      : null

    const idRaw = orderPayload.id
    const sourceOrderId = idRaw != null ? String(idRaw) : ''
    const numberRaw = orderPayload.number ?? idRaw

    return {
      sourceOrderId,
      sourceOrderNumber: numberRaw != null ? String(numberRaw) : null,
      status: mapWooCommerceStatusToErp(
        typeof orderPayload.status === 'string' ? orderPayload.status : null,
      ),
      fulfillmentStatus:
        typeof orderPayload.status === 'string' ? orderPayload.status : null,
      financialStatus:
        typeof orderPayload.payment_method === 'string'
          ? orderPayload.payment_method
          : null,
      customerName,
      customerPhone:
        typeof billing?.phone === 'string' && billing.phone.trim()
          ? billing.phone.trim()
          : null,
      customerEmail:
        typeof billing?.email === 'string' && billing.email.trim()
          ? billing.email.trim()
          : null,
      shippingAddress,
      totalPrice: toNumber(orderPayload.total),
      currency:
        typeof orderPayload.currency === 'string' && orderPayload.currency.trim()
          ? orderPayload.currency.trim().toUpperCase()
          : 'TND',
      lineItems,
      rawPayload: orderPayload,
      sourceCreatedAt:
        typeof orderPayload.date_created === 'string'
          ? new Date(orderPayload.date_created)
          : null,
      sourceUpdatedAt:
        typeof orderPayload.date_modified === 'string'
          ? new Date(orderPayload.date_modified)
          : null,
      sourceCancelledAt:
        orderPayload.status === 'cancelled' &&
        typeof orderPayload.date_modified === 'string'
          ? new Date(orderPayload.date_modified)
          : null,
      sourceClosedAt:
        orderPayload.status === 'completed' &&
        typeof orderPayload.date_modified === 'string'
          ? new Date(orderPayload.date_modified)
          : null,
    }
  }

  async fetchOrders(
    integration: ChannelIntegrationForAdapter,
    params?: Record<string, string | number | boolean | null | undefined>,
  ): Promise<Record<string, unknown>[]> {
    const client = this.clientFor(integration)
    const perPage = Number(params?.per_page ?? 50) || 50
    const q: Record<string, unknown> = {
      per_page: perPage,
      orderby: params?.orderby ?? 'modified',
      order: params?.order ?? 'asc',
      status: params?.status ?? 'any',
    }
    if (params?.after) q.after = params.after

    const all: Record<string, unknown>[] = []
    let page = 1
    let totalPages = 1

    while (page <= totalPages) {
      const env = await client.request('GET', '/orders', {
        params: { ...q, page },
      })
      if (env.status >= 400) {
        this.logger.warn(
          `WooCommerce fetchOrders page=${page} status=${env.status}: ${env.text.slice(0, 300)}`,
        )
        break
      }
      const batch = Array.isArray(env.json) ? (env.json as Record<string, unknown>[]) : []
      all.push(...batch)
      totalPages = env.totalPages ?? (batch.length < perPage ? page : page + 1)
      if (batch.length === 0) break
      page += 1
    }

    return all
  }

  async fetchOne(
    integration: ChannelIntegrationForAdapter,
    sourceOrderId: string,
  ): Promise<Record<string, unknown> | null> {
    const client = this.clientFor(integration)
    const env = await client.get(`/orders/${encodeURIComponent(sourceOrderId)}`)
    if (env.status === 404) return null
    if (env.status >= 400 || !env.json || typeof env.json !== 'object') return null
    return env.json as Record<string, unknown>
  }

  verifyWebhookSignature(
    _payload: Record<string, unknown>,
    headers: Record<string, string | string[] | undefined>,
    integration?: { webhookSecret?: string | null } | null,
    rawBody?: string | Buffer,
  ): boolean {
    const secret = integration?.webhookSecret?.trim()
    if (!secret) return false
    const provided = headerFirst(headers, 'x-wc-webhook-signature')?.trim()
    if (!provided) return false
    const body =
      rawBody != null
        ? typeof rawBody === 'string'
          ? rawBody
          : rawBody.toString('utf8')
        : ''
    if (!body) return false
    const expected = crypto.createHmac('sha256', secret).update(body, 'utf8').digest('base64')
    try {
      const a = Buffer.from(provided)
      const b = Buffer.from(expected)
      if (a.length !== b.length) return false
      return crypto.timingSafeEqual(a, b)
    } catch {
      return false
    }
  }

  async handleWebhook(args: {
    payload: Record<string, unknown>
    headers: Record<string, string | string[] | undefined>
  }): Promise<{ integrationId?: string; order: Record<string, unknown> } | null> {
    const topic = headerFirst(args.headers, 'x-wc-webhook-topic')?.trim().toLowerCase() ?? ''
    const payload = args.payload
    if (!payload || typeof payload !== 'object') return null

    if (topic === 'order.deleted') {
      return {
        order: {
          ...payload,
          status: 'cancelled',
        },
      }
    }

    if (
      topic === 'order.created' ||
      topic === 'order.updated' ||
      topic === '' ||
      payload.id != null
    ) {
      return { order: payload }
    }

    return null
  }

  getOAuthUrl(_params: ChannelOAuthUrlParams): string {
    throw new BadRequestException('WooCommerce does not use OAuth')
  }

  async handleOAuthCallback(_params: ChannelOAuthCallbackParams): Promise<ChannelOAuthCallbackResult> {
    throw new BadRequestException('WooCommerce does not use OAuth')
  }

  getApiClient(integration: ChannelIntegrationForAdapter): ChannelApiClient {
    return this.clientFor(integration)
  }

  verifyRequest(headers: Record<string, string>, body: unknown): boolean {
    return this.verifyWebhookSignature(
      typeof body === 'object' && body ? (body as Record<string, unknown>) : {},
      headers,
      { webhookSecret: headers['x-wc-webhook-secret'] ?? headers['X-WC-Webhook-Secret'] },
      typeof body === 'string' ? body : JSON.stringify(body ?? {}),
    )
  }

  async registerWebhooks(params: {
    integration: ChannelIntegrationForAdapter
    backendPublicUrl: string
    webhookSecret: string
  }): Promise<ChannelWebhookRegistrationResult> {
    const base = params.backendPublicUrl.trim().replace(/\/$/, '')
    if (!isHttpsPublicBackendUrl(base)) {
      this.logger.warn('[WEBHOOK-REG] WooCommerce: BACKEND_PUBLIC_URL not HTTPS')
      return { registered: [], skipped: [], failed: ['BACKEND_NOT_HTTPS'] }
    }

    const client = this.clientFor(params.integration)
    const deliveryUrl = `${base}/webhooks/woocommerce`
    const registered: string[] = []
    const skipped: string[] = []
    const failed: string[] = []
    const webhookIds: Record<string, number> = {}

    let existing: WooCommerceWebhookRecord[] = []
    try {
      existing = (await this.getRegisteredWebhooks(params.integration)) as WooCommerceWebhookRecord[]
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      this.logger.warn(`[WEBHOOK-REG] WooCommerce list webhooks failed: ${msg}`)
      return { registered, skipped, failed: ['LIST_FAILED'] }
    }

    const deliveryNorm = deliveryUrl.toLowerCase()

    for (const topic of WEBHOOK_TOPICS) {
      const found = existing.find(
        (w) =>
          w.topic === topic &&
          w.delivery_url.trim().toLowerCase().includes(deliveryNorm),
      )
      if (found) {
        skipped.push(topic)
        webhookIds[topic] = found.id
        continue
      }

      try {
        const env = await client.post('/webhooks', {
          name: `After Lead - ${topic}`,
          topic,
          delivery_url: deliveryUrl,
          secret: params.webhookSecret,
          status: 'active',
        })
        if (env.status >= 400) {
          failed.push(topic)
          continue
        }
        const created = env.json as WooCommerceWebhookRecord | null
        if (created?.id != null) {
          webhookIds[topic] = Number(created.id)
        }
        registered.push(topic)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        this.logger.warn(`[WEBHOOK-REG] WooCommerce ${topic} failed: ${msg}`)
        failed.push(topic)
      }
    }

    return { registered, skipped, failed, webhookIds }
  }

  async getRegisteredWebhooks(
    integration: ChannelIntegrationForAdapter,
  ): Promise<WooCommerceWebhookRecord[]> {
    const client = this.clientFor(integration)
    const env = await client.get('/webhooks', { per_page: 100 })
    if (env.status >= 400 || !Array.isArray(env.json)) return []
    return env.json as WooCommerceWebhookRecord[]
  }

  async deleteWebhook(
    integration: ChannelIntegrationForAdapter,
    webhookId: string,
  ): Promise<void> {
    const client = this.clientFor(integration)
    await client.delete(`/webhooks/${encodeURIComponent(webhookId)}`, { force: true })
  }

  override async syncProducts(args: {
    shopDomain?: string | null
    accessToken?: string | null
    apiKey?: string | null
    apiSecret?: string | null
  }): Promise<ChannelCatalogVariant[]> {
    const integration: ChannelIntegrationForAdapter = {
      id: '',
      tenantId: '',
      type: 'WOOCOMMERCE',
      shopDomain: args.shopDomain ?? null,
      accessToken: args.accessToken ?? null,
      apiKey: args.apiKey ?? null,
      apiSecret: args.apiSecret ?? null,
      webhookSecret: null,
    }
    const client = this.clientFor(integration)
    const out: ChannelCatalogVariant[] = []

    let page = 1
    let totalPages = 1
    while (page <= totalPages) {
      const env = await client.request('GET', '/products', {
        params: { per_page: 100, page, status: 'publish' },
      })
      if (env.status >= 400) {
        throw new BadGatewayException(
          `WooCommerce products fetch failed (${env.status})`,
        )
      }
      const products = Array.isArray(env.json)
        ? (env.json as Record<string, unknown>[])
        : []
      totalPages = env.totalPages ?? (products.length < 100 ? page : page + 1)

      for (const product of products) {
        const pid = product.id != null ? String(product.id) : ''
        const pTitle =
          typeof product.name === 'string' && product.name.trim()
            ? product.name.trim()
            : pid
        const productType =
          typeof product.type === 'string' ? product.type.trim().toLowerCase() : 'simple'

        if (productType === 'variable' && pid) {
          const varEnv = await client.get(`/products/${pid}/variations`, { per_page: 100 })
          const variations = Array.isArray(varEnv.json)
            ? (varEnv.json as Record<string, unknown>[])
            : []
          for (const v of variations) {
            const vid = v.id != null ? String(v.id) : ''
            if (!vid) continue
            const attrs = Array.isArray(v.attributes) ? v.attributes : []
            const attrLabel = attrs
              .map((a) => {
                const row = a as Record<string, unknown>
                const opt = row.option ?? row.name
                return opt != null ? String(opt).trim() : ''
              })
              .filter(Boolean)
              .join(' / ')
            const name = attrLabel ? `${pTitle} - ${attrLabel}` : pTitle
            out.push({
              sourceVariantId: vid,
              sourceProductId: pid,
              channelSku: typeof v.sku === 'string' && v.sku.trim() ? v.sku : null,
              name,
              price: v.price != null ? toNumber(v.price) : null,
              inventoryQuantity:
                v.stock_quantity != null ? Math.max(0, Math.trunc(Number(v.stock_quantity))) : null,
            })
          }
        } else if (pid) {
          out.push({
            sourceVariantId: pid,
            sourceProductId: pid,
            channelSku:
              typeof product.sku === 'string' && product.sku.trim() ? product.sku : null,
            name: pTitle,
            price: product.price != null ? toNumber(product.price) : null,
            inventoryQuantity:
              product.stock_quantity != null
                ? Math.max(0, Math.trunc(Number(product.stock_quantity)))
                : null,
          })
        }
      }

      if (products.length === 0) break
      page += 1
    }

    return out
  }

  /** Teste les identifiants REST (system_status). */
  async testConnection(siteUrl: string, consumerKey: string, consumerSecret: string): Promise<void> {
    const baseUrl = normalizeWooCommerceSiteUrl(siteUrl)
    const client = new WooCommerceRestApiClient(baseUrl, consumerKey.trim(), consumerSecret.trim())
    const env = await client.get('/system_status')
    if (env.status >= 400) {
      throw new BadRequestException(
        'Identifiants WooCommerce invalides ou permissions insuffisantes.',
      )
    }
  }

  resolveShopDomainFromWebhookSource(
    headers: Record<string, string | string[] | undefined>,
  ): string | null {
    const source = headerFirst(headers, 'x-wc-webhook-source')?.trim()
    if (!source) return null
    try {
      return normalizeWooCommerceSiteUrl(source)
    } catch {
      return null
    }
  }

  findIntegrationShopDomainMatch(
    integrationShopDomain: string | null | undefined,
    webhookSource: string | null | undefined,
  ): boolean {
    return wooCommerceSiteUrlsMatch(integrationShopDomain, webhookSource)
  }
}

/** Extrait UTM / COD depuis payload WooCommerce brut (ingestion). */
export function extractWooCommerceMarketingFields(rawOrder: Record<string, unknown>): {
  utmSource: string | null
  utmMedium: string | null
  utmCampaign: string | null
  paymentMethod: string | null
  isCod: boolean
} {
  const paymentMethod =
    typeof rawOrder.payment_method === 'string' && rawOrder.payment_method.trim()
      ? rawOrder.payment_method.trim()
      : null
  const isCod = paymentMethod?.toLowerCase() === 'cod'
  const meta = rawOrder.meta_data
  return {
    utmSource: metaValue(meta, '_utm_source'),
    utmMedium: metaValue(meta, '_utm_medium'),
    utmCampaign: metaValue(meta, '_utm_campaign'),
    paymentMethod,
    isCod,
  }
}
