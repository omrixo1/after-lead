import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common'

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
  extractPrestaShopList,
  extractPrestaShopOne,
  formatPrestaShopFilterDate,
  normalizePrestaShopSiteUrl,
  psField,
  psInt,
  psNumber,
} from './prestashop.util'

const FETCH_TIMEOUT_MS = 25_000
const PRESTASHOP_API_PREFIX = '/api'

type PsSyncCache = {
  addresses: Map<string, Record<string, unknown>>
  customers: Map<string, Record<string, unknown>>
  currencies: Map<string, string>
  orderStates: Map<string, string>
}

function emptyCache(): PsSyncCache {
  return {
    addresses: new Map(),
    customers: new Map(),
    currencies: new Map(),
    orderStates: new Map(),
  }
}

function associationRows(
  order: Record<string, unknown>,
): Record<string, unknown>[] {
  const assoc = order.associations
  if (!assoc || typeof assoc !== 'object') return []
  const rowsRoot = (assoc as Record<string, unknown>).order_rows
  if (!rowsRoot || typeof rowsRoot !== 'object') return []
  const rowContainer = rowsRoot as Record<string, unknown>
  const raw = rowContainer.order_row ?? rowContainer
  if (Array.isArray(raw)) {
    return raw.filter((x) => x && typeof x === 'object') as Record<string, unknown>[]
  }
  if (raw && typeof raw === 'object') return [raw as Record<string, unknown>]
  return []
}

export function mapPrestaShopStatusToErp(
  stateName: string | null | undefined,
): NormalizedOrder['status'] {
  const name = (stateName ?? '').trim().toLowerCase()
  if (!name) return 'OPEN'
  if (/cancel|annul|refus/i.test(name)) return 'CANCELLED'
  if (/refund|rembours/i.test(name)) return 'RETURNED'
  if (/shipp|expédi|deliver|livré|sent|transit/i.test(name)) return 'SHIPPED'
  if (/process|prépar|prepar|payment accepted|paid|payé|valid/i.test(name)) {
    return 'CONFIRMED'
  }
  if (/await|attent|pending|bank|check|cheque|hold|paiement en cours/i.test(name)) {
    return 'OPEN'
  }
  return 'OPEN'
}

class PrestaShopRestApiClient implements ChannelApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
  ) {}

  private authHeader(): string {
    const token = Buffer.from(`${this.apiKey}:`, 'utf8').toString('base64')
    return `Basic ${token}`
  }

  async request(
    method: string,
    path: string,
    options?: { params?: Record<string, unknown>; body?: unknown },
  ): Promise<ChannelApiEnvelope> {
    const p = path.startsWith('/') ? path : `/${path}`
    const url = new URL(`${this.baseUrl}${PRESTASHOP_API_PREFIX}${p}`)
    if (options?.params) {
      for (const [k, v] of Object.entries(options.params)) {
        if (v == null || v === '') continue
        url.searchParams.set(k, String(v))
      }
    }
    if (!url.searchParams.has('output_format')) {
      url.searchParams.set('output_format', 'JSON')
    }
    const res = await fetch(url.toString(), {
      method,
      headers: {
        Accept: 'application/json',
        Authorization: this.authHeader(),
        'Output-Format': 'JSON',
        ...(options?.body != null ? { 'Content-Type': 'application/xml' } : {}),
      },
      body: options?.body != null ? String(options.body) : undefined,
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
    return {
      status: res.status,
      json,
      text,
      headerLink: res.headers.get('link'),
      headerShopApiCallLimit: null,
    }
  }

  async get(path: string, params?: Record<string, unknown>): Promise<ChannelApiEnvelope> {
    return this.request('GET', path, { params })
  }

  async post(path: string, body: unknown): Promise<ChannelApiEnvelope> {
    return this.request('POST', path, { body })
  }

  async delete(path: string, params?: Record<string, unknown>): Promise<ChannelApiEnvelope> {
    return this.request('DELETE', path, { params })
  }
}

@Injectable()
export class PrestaShopAdapter extends BaseChannelAdapter {
  readonly type = 'PRESTASHOP' as const

  private readonly logger = new Logger(PrestaShopAdapter.name)

  private clientFor(integration: ChannelIntegrationForAdapter): PrestaShopRestApiClient {
    const key = integration.apiKey?.trim()
    const site = integration.shopDomain?.trim()
    if (!key || !site) {
      throw new BadRequestException('PrestaShop credentials or site URL missing')
    }
    const baseUrl = normalizePrestaShopSiteUrl(site)
    return new PrestaShopRestApiClient(baseUrl, key)
  }

  normalizeOrder(orderPayload: Record<string, unknown>): NormalizedOrder {
    const enriched = orderPayload._prestashop as
      | {
          deliveryAddress?: Record<string, unknown> | null
          customer?: Record<string, unknown> | null
          currency?: string | null
          orderStateName?: string | null
        }
      | undefined

    const delivery = enriched?.deliveryAddress ?? null
    const customer = enriched?.customer ?? null
    const first = psField(delivery?.firstname) || psField(customer?.firstname)
    const last = psField(delivery?.lastname) || psField(customer?.lastname)
    const customerName = `${first} ${last}`.trim() || null

    const phone =
      psField(delivery?.phone_mobile) ||
      psField(delivery?.phone) ||
      psField(customer?.phone) ||
      psField(customer?.phone_mobile) ||
      null

    const lineItemsRaw = associationRows(orderPayload)
    const lineItems = lineItemsRaw.map((row) => {
      const productId = psField(row.product_id)
      const attrId = psInt(row.product_attribute_id)
      const sourceVariantId =
        attrId > 0 ? String(attrId) : productId ? String(productId) : undefined
      const sourceProductId = productId || undefined
      const sku = psField(row.product_reference) || psField(row.product_ean13) || null
      const priceRaw =
        row.unit_price_tax_incl ??
        row.product_price ??
        row.unit_price_tax_excl ??
        null
      return {
        channelType: this.type,
        sourceVariantId,
        sourceProductId,
        channelSku: sku || null,
        name: psField(row.product_name) || 'Article',
        quantity: psInt(row.product_quantity) || psNumber(row.product_quantity),
        price: priceRaw == null || priceRaw === '' ? null : psNumber(priceRaw),
      }
    })

    const shippingAddress = delivery
      ? {
          address1: psField(delivery.address1),
          address2: psField(delivery.address2),
          city: psField(delivery.city),
          zip: psField(delivery.postcode),
          country: psField(delivery.id_country),
          phone,
          name: customerName,
        }
      : null

    const sourceOrderId = psField(orderPayload.id)
    const reference = psField(orderPayload.reference)
    const stateName = enriched?.orderStateName ?? null
    const status = mapPrestaShopStatusToErp(stateName)
    const payment = psField(orderPayload.payment)
    const moduleName = psField(orderPayload.module).toLowerCase()
    const dateAdd = psField(orderPayload.date_add)
    const dateUpd = psField(orderPayload.date_upd)

    return {
      sourceOrderId,
      sourceOrderNumber: reference || sourceOrderId || null,
      status,
      fulfillmentStatus: stateName ?? (psField(orderPayload.current_state) || null),
      financialStatus: payment || moduleName || null,
      customerName,
      customerPhone: phone,
      customerEmail: psField(customer?.email) || null,
      shippingAddress,
      totalPrice: psNumber(orderPayload.total_paid_tax_incl ?? orderPayload.total_paid),
      currency: (enriched?.currency ?? 'TND').toUpperCase(),
      lineItems,
      rawPayload: orderPayload,
      sourceCreatedAt: dateAdd ? new Date(dateAdd.replace(' ', 'T')) : null,
      sourceUpdatedAt: dateUpd ? new Date(dateUpd.replace(' ', 'T')) : null,
      sourceCancelledAt:
        status === 'CANCELLED' && dateUpd ? new Date(dateUpd.replace(' ', 'T')) : null,
      sourceClosedAt:
        status === 'SHIPPED' && dateUpd ? new Date(dateUpd.replace(' ', 'T')) : null,
    }
  }

  private async loadOrderStates(
    client: PrestaShopRestApiClient,
    cache: PsSyncCache,
  ): Promise<void> {
    if (cache.orderStates.size > 0) return
    const env = await client.get('/order_states', {
      display: '[id,name]',
      limit: '0,500',
    })
    if (env.status >= 400) return
    for (const row of extractPrestaShopList(env.json, 'order_states', 'order_state')) {
      const id = psField(row.id)
      const name = psField(row.name)
      if (id) cache.orderStates.set(id, name)
    }
  }

  private async getAddress(
    client: PrestaShopRestApiClient,
    id: string,
    cache: PsSyncCache,
  ): Promise<Record<string, unknown> | null> {
    if (cache.addresses.has(id)) return cache.addresses.get(id) ?? null
    const env = await client.get(`/addresses/${encodeURIComponent(id)}`, { display: 'full' })
    if (env.status >= 400) return null
    const row = extractPrestaShopOne(env.json, 'address')
    if (row) cache.addresses.set(id, row)
    return row
  }

  private async getCustomer(
    client: PrestaShopRestApiClient,
    id: string,
    cache: PsSyncCache,
  ): Promise<Record<string, unknown> | null> {
    if (cache.customers.has(id)) return cache.customers.get(id) ?? null
    const env = await client.get(`/customers/${encodeURIComponent(id)}`, {
      display: '[id,firstname,lastname,email,phone,phone_mobile]',
    })
    if (env.status >= 400) return null
    const row = extractPrestaShopOne(env.json, 'customer')
    if (row) cache.customers.set(id, row)
    return row
  }

  private async getCurrencyIso(
    client: PrestaShopRestApiClient,
    id: string,
    cache: PsSyncCache,
  ): Promise<string> {
    if (cache.currencies.has(id)) return cache.currencies.get(id) ?? 'TND'
    const env = await client.get(`/currencies/${encodeURIComponent(id)}`, {
      display: '[id,iso_code]',
    })
    if (env.status >= 400) {
      cache.currencies.set(id, 'TND')
      return 'TND'
    }
    const row = extractPrestaShopOne(env.json, 'currency')
    const iso = psField(row?.iso_code).toUpperCase() || 'TND'
    cache.currencies.set(id, iso)
    return iso
  }

  private async enrichOrder(
    client: PrestaShopRestApiClient,
    order: Record<string, unknown>,
    cache: PsSyncCache,
  ): Promise<Record<string, unknown>> {
    let full = order
    const id = psField(order.id)
    if (!id) return order
    if (associationRows(order).length === 0) {
      const env = await client.get(`/orders/${encodeURIComponent(id)}`, { display: 'full' })
      if (env.status < 400) {
        const one = extractPrestaShopOne(env.json, 'order')
        if (one) full = one
      }
    }

    await this.loadOrderStates(client, cache)

    const deliveryId = psField(full.id_address_delivery)
    const customerId = psField(full.id_customer)
    const currencyId = psField(full.id_currency)
    const stateId = psField(full.current_state)

    const [deliveryAddress, customer, currency] = await Promise.all([
      deliveryId ? this.getAddress(client, deliveryId, cache) : Promise.resolve(null),
      customerId ? this.getCustomer(client, customerId, cache) : Promise.resolve(null),
      currencyId ? this.getCurrencyIso(client, currencyId, cache) : Promise.resolve('TND'),
    ])

    return {
      ...full,
      _prestashop: {
        deliveryAddress,
        customer,
        currency,
        orderStateName: stateId ? cache.orderStates.get(stateId) ?? null : null,
      },
    }
  }

  async fetchOrders(
    integration: ChannelIntegrationForAdapter,
    params?: Record<string, string | number | boolean | null | undefined>,
  ): Promise<Record<string, unknown>[]> {
    const client = this.clientFor(integration)
    const cache = emptyCache()
    const pageSize = Number(params?.limit ?? 50) || 50
    const sinceRaw = params?.updated_after ?? params?.after
    const sinceIso =
      typeof sinceRaw === 'string' && sinceRaw.trim()
        ? sinceRaw.trim()
        : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    const sinceFilter = formatPrestaShopFilterDate(sinceIso)

    const all: Record<string, unknown>[] = []
    let offset = 0

    while (true) {
      const env = await client.get('/orders', {
        display: 'full',
        date: '1',
        'filter[date_upd]': `>[${sinceFilter}]`,
        sort: '[date_upd_ASC]',
        limit: `${offset},${pageSize}`,
      })
      if (env.status >= 400) {
        this.logger.warn(
          `PrestaShop fetchOrders offset=${offset} status=${env.status}: ${env.text.slice(0, 300)}`,
        )
        break
      }
      const batch = extractPrestaShopList(env.json, 'orders', 'order')
      if (batch.length === 0) break

      for (const row of batch) {
        try {
          all.push(await this.enrichOrder(client, row, cache))
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e)
          this.logger.warn(`PrestaShop enrich order ${psField(row.id)} failed: ${msg}`)
        }
      }

      if (batch.length < pageSize) break
      offset += pageSize
    }

    return all
  }

  async fetchOne(
    integration: ChannelIntegrationForAdapter,
    sourceOrderId: string,
  ): Promise<Record<string, unknown> | null> {
    const client = this.clientFor(integration)
    const env = await client.get(`/orders/${encodeURIComponent(sourceOrderId)}`, {
      display: 'full',
    })
    if (env.status === 404) return null
    if (env.status >= 400) return null
    const order = extractPrestaShopOne(env.json, 'order')
    if (!order) return null
    return this.enrichOrder(client, order, emptyCache())
  }

  verifyWebhookSignature(): boolean {
    return false
  }

  async handleWebhook(): Promise<{ integrationId?: string; order: Record<string, unknown> } | null> {
    return null
  }

  getOAuthUrl(_params: ChannelOAuthUrlParams): string {
    throw new BadRequestException('PrestaShop does not use OAuth for webservice')
  }

  async handleOAuthCallback(
    _params: ChannelOAuthCallbackParams,
  ): Promise<ChannelOAuthCallbackResult> {
    throw new BadRequestException('PrestaShop does not use OAuth for webservice')
  }

  getApiClient(integration: ChannelIntegrationForAdapter): ChannelApiClient {
    return this.clientFor(integration)
  }

  verifyRequest(): boolean {
    return false
  }

  async registerWebhooks(): Promise<ChannelWebhookRegistrationResult> {
    return {
      registered: [],
      skipped: ['NOT_SUPPORTED'],
      failed: [],
    }
  }

  async getRegisteredWebhooks(): Promise<unknown[]> {
    return []
  }

  async deleteWebhook(): Promise<void> {
    /* PrestaShop webservice classique : pas de webhooks natifs */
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
      type: 'PRESTASHOP',
      shopDomain: args.shopDomain ?? null,
      accessToken: args.accessToken ?? null,
      apiKey: args.apiKey ?? null,
      apiSecret: args.apiSecret ?? null,
      webhookSecret: null,
    }
    const client = this.clientFor(integration)
    const out: ChannelCatalogVariant[] = []
    const stockByKey = new Map<string, number>()

    let offset = 0
    const pageSize = 100
    while (true) {
      const env = await client.get('/products', {
        display: '[id,name,reference,price,active,id_default_combination]',
        'filter[active]': '1',
        limit: `${offset},${pageSize}`,
      })
      if (env.status >= 400) {
        throw new BadGatewayException(`PrestaShop products fetch failed (${env.status})`)
      }
      const products = extractPrestaShopList(env.json, 'products', 'product')
      if (products.length === 0) break

      for (const product of products) {
        const pid = psField(product.id)
        if (!pid) continue
        const pTitle = psField(product.name) || pid
        const defaultComb = psInt(product.id_default_combination)

        const stockEnv = await client.get('/stock_availables', {
          display: '[id,id_product,id_product_attribute,quantity]',
          'filter[id_product]': pid,
          limit: '0,200',
        })
        if (stockEnv.status < 400) {
          for (const s of extractPrestaShopList(
            stockEnv.json,
            'stock_availables',
            'stock_available',
          )) {
            const attrId = psInt(s.id_product_attribute)
            const qty = psInt(s.quantity)
            stockByKey.set(`${pid}:${attrId}`, qty)
          }
        }

        const combEnv = await client.get('/combinations', {
          display: '[id,id_product,reference,price]',
          'filter[id_product]': pid,
          limit: '0,200',
        })
        const combinations =
          combEnv.status < 400
            ? extractPrestaShopList(combEnv.json, 'combinations', 'combination')
            : []

        if (combinations.length > 0) {
          for (const comb of combinations) {
            const vid = psField(comb.id)
            if (!vid) continue
            const attrId = psInt(comb.id_product_attribute ?? vid)
            out.push({
              sourceVariantId: vid,
              sourceProductId: pid,
              channelSku: psField(comb.reference) || psField(product.reference) || null,
              name: pTitle,
              price: psNumber(comb.price) || psNumber(product.price) || null,
              inventoryQuantity: stockByKey.get(`${pid}:${attrId}`) ?? null,
            })
          }
        } else if (defaultComb > 0) {
          out.push({
            sourceVariantId: String(defaultComb),
            sourceProductId: pid,
            channelSku: psField(product.reference) || null,
            name: pTitle,
            price: psNumber(product.price) || null,
            inventoryQuantity: stockByKey.get(`${pid}:${defaultComb}`) ?? null,
          })
        } else {
          out.push({
            sourceVariantId: pid,
            sourceProductId: pid,
            channelSku: psField(product.reference) || null,
            name: pTitle,
            price: psNumber(product.price) || null,
            inventoryQuantity: stockByKey.get(`${pid}:0`) ?? null,
          })
        }
      }

      if (products.length < pageSize) break
      offset += pageSize
    }

    return out
  }

  /** Teste la clé webservice (liste racine /api). */
  async testConnection(siteUrl: string, apiKey: string): Promise<void> {
    const baseUrl = normalizePrestaShopSiteUrl(siteUrl)
    const client = new PrestaShopRestApiClient(baseUrl, apiKey.trim())
    const env = await client.get('/')
    if (env.status >= 400) {
      throw new BadRequestException(
        'Clé API PrestaShop invalide, webservice désactivé ou permissions insuffisantes.',
      )
    }
  }
}

/** Extrait paiement / COD depuis payload PrestaShop enrichi. */
export function extractPrestaShopMarketingFields(rawOrder: Record<string, unknown>): {
  utmSource: string | null
  utmMedium: string | null
  utmCampaign: string | null
  paymentMethod: string | null
  isCod: boolean
} {
  const payment =
    psField(rawOrder.payment).trim() ||
    psField(rawOrder.payment_method).trim() ||
    null
  const moduleName = psField(rawOrder.module).toLowerCase()
  const isCod =
    moduleName === 'ps_cashondelivery' ||
    moduleName.includes('cashondelivery') ||
    (payment != null && /cash|livraison|cod|contre remb/i.test(payment))
  return {
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    paymentMethod: payment,
    isCod,
  }
}
