import {
  Injectable,
  Logger,
  NotImplementedException,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import * as crypto from 'crypto'
import type { ChannelType, UniversalOrder } from '@prisma/client'
import { Prisma } from '@prisma/client'

import { requireTenantId } from '../common/require-tenant.util'
import { resolveBackendPublicUrl } from '../common/backend-public-url'
import { AppSettingsService } from '../app-settings/app-settings.service'
import { CrmService } from '../crm/crm.service'
import { FxService } from '../currency/fx.service'
import { normalizeMoneyAmount } from '../currency/money.util'
import { InventoryService } from '../inventory/inventory.service'
import { PrismaService } from '../prisma/prisma.service'
import { buildFulfillmentModesSnapshot } from '../shopify/resolve-execution-fulfillment-type'
import { OrderLifecycleService } from '../shopify/order-lifecycle.service'

import { ManualAdapter } from './adapters/manual.adapter'
import { ApiAdapter } from './adapters/api.adapter'
import { PrestaShopAdapter } from './adapters/prestashop.adapter'
import { ShopifyAdapter } from './adapters/shopify.adapter'
import { WoocommerceAdapter } from './adapters/woocommerce.adapter'
import { extractApiMarketingFields } from './adapters/api.adapter'
import { extractPrestaShopMarketingFields } from './adapters/prestashop.adapter'
import { extractWooCommerceMarketingFields } from './adapters/woocommerce.adapter'
import { normalizeWooCommerceSiteUrl, wooCommerceSiteUrlsMatch } from './adapters/woocommerce.util'
import type { ChannelIntegrationForAdapter } from './base-channel.adapter'
import { BaseChannelAdapter } from './base-channel.adapter'
import { FulfillmentCenterAutoRoutingService } from './fulfillment-center-auto-routing.service'
import { WebhookReplayService } from './webhook-replay.service'
import { backfillTenantOrderCurrencies } from '../currency/fx-order-backfill.util'

@Injectable()
export class ChannelService {
  private readonly logger = new Logger(ChannelService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly appSettings: AppSettingsService,
    private readonly shopifyAdapter: ShopifyAdapter,
    private readonly woocommerceAdapter: WoocommerceAdapter,
    private readonly prestashopAdapter: PrestaShopAdapter,
    private readonly manualAdapter: ManualAdapter,
    private readonly apiAdapter: ApiAdapter,
    private readonly orderLifecycle: OrderLifecycleService,
    private readonly crm: CrmService,
    private readonly fulfillmentCenterAutoRouting: FulfillmentCenterAutoRoutingService,
    private readonly inventory: InventoryService,
    private readonly webhookReplay: WebhookReplayService,
    private readonly fx: FxService,
  ) {}

  resolveAdapter(channelType: ChannelType): BaseChannelAdapter {
    if (channelType === 'SHOPIFY') return this.shopifyAdapter
    if (channelType === 'WOOCOMMERCE') return this.woocommerceAdapter
    if (channelType === 'PRESTASHOP') return this.prestashopAdapter
    if (channelType === 'MANUAL') return this.manualAdapter
    if (channelType === 'API') return this.apiAdapter
    throw new NotImplementedException(
      `No adapter implemented for channel type ${channelType}`,
    )
  }

  private readonly channelIntegrationAdapterSelect = {
    id: true,
    tenantId: true,
    type: true,
    shopDomain: true,
    accessToken: true,
    webhookSecret: true,
    apiKey: true,
    apiSecret: true,
    config: true,
    status: true,
  } as const

  private toIntegrationForAdapter(row: {
    id: string
    tenantId: string
    type: ChannelType
    shopDomain: string | null
    accessToken: string | null
    webhookSecret?: string | null
    apiKey?: string | null
    apiSecret?: string | null
  }): ChannelIntegrationForAdapter {
    return {
      id: row.id,
      tenantId: row.tenantId,
      type: row.type,
      shopDomain: row.shopDomain,
      accessToken: row.accessToken,
      webhookSecret: row.webhookSecret ?? null,
      apiKey: row.apiKey ?? null,
      apiSecret: row.apiSecret ?? null,
    }
  }

  integrationHasSyncCredentials(row: {
    type: ChannelType
    accessToken: string | null
    apiKey: string | null
    apiSecret: string | null
    shopDomain: string | null
  }): boolean {
    if (row.type === 'WOOCOMMERCE') {
      return Boolean(
        row.shopDomain?.trim() && row.apiKey?.trim() && row.apiSecret?.trim(),
      )
    }
    if (row.type === 'PRESTASHOP') {
      return Boolean(row.shopDomain?.trim() && row.apiKey?.trim())
    }
    if (row.type === 'API') {
      return false
    }
    return Boolean(row.accessToken?.trim())
  }

  buildOrderSyncParams(
    channelType: ChannelType,
    lastSyncAt: Date | null,
  ): Record<string, string | number | boolean | null | undefined> {
    const updatedAtMin = lastSyncAt
      ? new Date(lastSyncAt.getTime() - 2 * 60 * 1000)
      : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    if (channelType === 'WOOCOMMERCE') {
      return {
        after: updatedAtMin.toISOString(),
        per_page: 50,
        orderby: 'modified',
        order: 'asc',
      }
    }
    if (channelType === 'PRESTASHOP') {
      return {
        updated_after: updatedAtMin.toISOString(),
        limit: 50,
      }
    }
    return {
      status: 'any',
      limit: 250,
      updated_at_min: updatedAtMin.toISOString(),
    }
  }

  /**
   * Secret pour vérifier `X-Shopify-Hmac-Sha256` (aligné sur l’ancien flux webhook).
   */
  async resolveShopifyWebhookVerificationSecret(
    tenantId: string,
    integrationWebhookSecret: string | null,
  ): Promise<{ secret: string; usedRandomFallback: boolean }> {
    const fromEnv = this.config.get<string>('SHOPIFY_WEBHOOK_SECRET')?.trim()
    if (fromEnv) return { secret: fromEnv, usedRandomFallback: false }
    const fromRow = integrationWebhookSecret?.trim()
    if (fromRow) return { secret: fromRow, usedRandomFallback: false }
    const oauth = await this.appSettings.getShopifyOAuthStored(tenantId)
    const fromOauth = oauth.clientSecret?.trim()
    if (fromOauth) return { secret: fromOauth, usedRandomFallback: false }
    return { secret: crypto.randomBytes(32).toString('hex'), usedRandomFallback: true }
  }

  private backendPublicUrl(): string {
    return resolveBackendPublicUrl(this.config)
  }

  /**
   * Enregistre les 3 webhooks GDPR obligatoires (révision App Store Shopify).
   */
  async registerMandatoryShopifyComplianceWebhooks(
    integrationId: string,
  ): Promise<{ registered: string[]; skipped: string[]; failed: string[] }> {
    const row = await this.prisma.channelIntegration.findUnique({
      where: { id: integrationId },
      select: {
        id: true,
        tenantId: true,
        type: true,
        shopDomain: true,
        accessToken: true,
        status: true,
      },
    })
    if (!row || row.type !== 'SHOPIFY' || row.status !== 'CONNECTED' || !row.accessToken?.trim()) {
      return { registered: [], skipped: [], failed: ['INVALID_INTEGRATION'] }
    }
    return this.shopifyAdapter.registerMandatoryComplianceWebhooks(
      this.toIntegrationForAdapter({ ...row, accessToken: row.accessToken }),
      this.backendPublicUrl(),
    )
  }

  /**
   * Enregistre les webhooks du canal via l’adaptateur (Shopify, WooCommerce à terme, no-op manuel).
   */
  async registerWebhooksForIntegration(
    integrationId: string,
    options?: { webhookSecret?: string },
  ): Promise<{ registered: string[]; skipped: string[]; failed: string[] }> {
    const row = await this.prisma.channelIntegration.findUnique({
      where: { id: integrationId },
      select: this.channelIntegrationAdapterSelect,
    })
    if (!row || row.status !== 'CONNECTED' || !this.integrationHasSyncCredentials(row)) {
      return { registered: [], skipped: [], failed: ['INVALID_INTEGRATION'] }
    }
    const adapter = this.resolveAdapter(row.type)
    const backendUrl = this.backendPublicUrl()
    let secret = options?.webhookSecret?.trim()
    if (!secret && row.type === 'SHOPIFY') {
      const r = await this.resolveShopifyWebhookVerificationSecret(
        row.tenantId,
        row.webhookSecret,
      )
      secret = r.secret
      if (r.usedRandomFallback) {
        this.logger.warn(
          `[WEBHOOK-REG] ${row.shopDomain ?? row.id}: aucun SHOPIFY_WEBHOOK_SECRET / secret stocké / secret OAuth — secret aléatoire ; le HMAC Shopify échouera tant que SHOPIFY_WEBHOOK_SECRET n’est pas défini (secret client API de l’app).`,
        )
      }
    }
    if (!secret) {
      secret = crypto.randomBytes(16).toString('hex')
    }
    const result = await adapter.registerWebhooks({
      integration: this.toIntegrationForAdapter(row),
      backendPublicUrl: backendUrl,
      webhookSecret: secret,
    })
    const existingConfig =
      row.config && typeof row.config === 'object' && !Array.isArray(row.config)
        ? (row.config as Record<string, unknown>)
        : {}
    await this.prisma.channelIntegration.update({
      where: { id: row.id },
      data: {
        webhookSecret: secret,
        ...(result.webhookIds
          ? {
              config: {
                ...existingConfig,
                webhookIds: result.webhookIds,
              } as Prisma.InputJsonValue,
            }
          : {}),
      },
    })
    return result
  }

  async syncWebhooksForAllStores(): Promise<{
    registered: number
    failed: number
    stores: Array<{ shopDomain: string; ok: boolean; error?: string }>
  }> {
    const rows = await this.prisma.channelIntegration.findMany({
      where: {
        status: 'CONNECTED',
        accessToken: { not: null },
      },
      select: {
        id: true,
        shopDomain: true,
        type: true,
      },
    })

    let registered = 0
    let failed = 0
    const stores: Array<{ shopDomain: string; ok: boolean; error?: string }> = []

    for (const row of rows) {
      const shop = row.shopDomain?.trim() ?? ''
      if (!shop) {
        failed += 1
        stores.push({
          shopDomain: '(missing)',
          ok: false,
          error: 'missing shopDomain',
        })
        continue
      }
      try {
        const res = await this.registerWebhooksForIntegration(row.id)
        if (res.failed.includes('INVALID_INTEGRATION')) {
          failed += 1
          stores.push({ shopDomain: shop, ok: false, error: 'invalid integration' })
          continue
        }
        registered += 1
        stores.push({ shopDomain: shop, ok: true })
      } catch (e) {
        failed += 1
        const msg = e instanceof Error ? e.message : String(e)
        this.logger.warn(`[WEBHOOK-REG] sync failed for ${shop}: ${msg}`)
        stores.push({ shopDomain: shop, ok: false, error: msg })
      }
    }

    return { registered, failed, stores }
  }

  private extractMarketingAndPaymentFields(
    rawOrder: Record<string, unknown>,
    channelType: ChannelType,
  ): {
    utmSource: string | null
    utmMedium: string | null
    utmCampaign: string | null
    paymentMethod: string | null
    isCod: boolean
  } {
    if (channelType === 'WOOCOMMERCE') {
      return extractWooCommerceMarketingFields(rawOrder)
    }
    if (channelType === 'PRESTASHOP') {
      return extractPrestaShopMarketingFields(rawOrder)
    }
    if (channelType === 'API') {
      return extractApiMarketingFields(rawOrder)
    }
    const attrsRaw = rawOrder.note_attributes
    const attrs = Array.isArray(attrsRaw) ? attrsRaw : []
    const attrMap = new Map<string, string>()
    for (const entry of attrs) {
      if (!entry || typeof entry !== 'object') continue
      const row = entry as Record<string, unknown>
      const name =
        typeof row.name === 'string' ? row.name.trim().toLowerCase() : ''
      const value = typeof row.value === 'string' ? row.value.trim() : ''
      if (!name || !value) continue
      attrMap.set(name, value)
    }
    const paymentNamesRaw = rawOrder.payment_gateway_names
    const paymentNames = Array.isArray(paymentNamesRaw) ? paymentNamesRaw : []
    const paymentMethodFirst = paymentNames.find(
      (p) => typeof p === 'string' && p.trim(),
    ) as string | undefined
    const paymentMethod = paymentMethodFirst?.trim() ?? null
    const isCod =
      paymentMethod != null
        ? paymentMethod.toLowerCase().includes('cod')
        : false
    let utmSource = attrMap.get('utm_source') ?? null
    let utmMedium = attrMap.get('utm_medium') ?? null
    let utmCampaign =
      attrMap.get('utm_campaign') ??
      attrMap.get('fb_campaign_id') ??
      attrMap.get('campaign_id') ??
      null

    const landingRaw = rawOrder.landing_site
    if (typeof landingRaw === 'string' && landingRaw.trim()) {
      try {
        const landingUrl = landingRaw.startsWith('http')
          ? landingRaw
          : `https://${landingRaw}`
        const parsed = new URL(landingUrl)
        utmSource = utmSource ?? parsed.searchParams.get('utm_source')
        utmMedium = utmMedium ?? parsed.searchParams.get('utm_medium')
        utmCampaign =
          utmCampaign ??
          parsed.searchParams.get('utm_campaign') ??
          parsed.searchParams.get('campaign_id')
      } catch {
        /* URL landing invalide */
      }
    }

    return {
      utmSource,
      utmMedium,
      utmCampaign,
      paymentMethod,
      isCod,
    }
  }

  async ingestOrder(
    integrationId: string,
    rawOrder: Record<string, unknown>,
    channelType: ChannelType,
    tenantId: string,
  ): Promise<UniversalOrder> {
    const tid = requireTenantId(tenantId)
    const integration = await this.prisma.channelIntegration.findFirst({
      where: {
        id: integrationId,
        tenantId: tid,
      },
      select: { id: true, tenantId: true, type: true, shopDomain: true },
    })
    if (!integration) throw new UnauthorizedException('Integration not found')
    const adapter = this.resolveAdapter(channelType)
    const normalized = adapter.normalizeOrder(rawOrder)

    const existing = await this.prisma.universalOrder.findUnique({
      where: {
        channelIntegrationId_sourceOrderId: {
          channelIntegrationId: integration.id,
          sourceOrderId: normalized.sourceOrderId,
        },
      },
      select: { id: true, status: true },
    })

    const marketingAndPayment = this.extractMarketingAndPaymentFields(rawOrder, channelType)
    const fulfillmentConfig = await this.prisma.fulfillmentConfig.findFirst({
      where: {
        tenantId: integration.tenantId,
        OR: [
          { channelIntegrationId: integration.id },
          { isDefault: true },
        ],
      },
      orderBy: [{ channelIntegrationId: 'desc' }, { isDefault: 'desc' }],
      select: { id: true, fulfillmentActiveModes: true, type: true },
    })

    const appSettingsRow = await this.prisma.appSettings.findUnique({
      where: { tenantId: integration.tenantId },
      select: { fulfillmentActiveModes: true },
    })
    const appModesRaw = appSettingsRow?.fulfillmentActiveModes
    const appModesFromJson = Array.isArray(appModesRaw)
      ? (appModesRaw as string[]).map((m) => String(m))
      : []
    const fulfillmentSettings = await this.appSettings.getFulfillmentSettings(
      integration.tenantId,
      integration.id,
    )
    const tenantActiveModes =
      appModesFromJson.length > 0
        ? appModesFromJson
        : fulfillmentSettings.fulfillmentActiveModes
    const fulfillmentModesSnapshot = buildFulfillmentModesSnapshot(
      tenantActiveModes,
      fulfillmentConfig?.type ?? null,
    )

    const usdToTnd = await this.fx.ensureTodayRate('USD', 'TND')
    const normalizedMoney = normalizeMoneyAmount(
      normalized.totalPrice,
      normalized.currency,
      usdToTnd,
    )

    const row = await this.prisma.universalOrder.upsert({
      where: {
        channelIntegrationId_sourceOrderId: {
          channelIntegrationId: integration.id,
          sourceOrderId: normalized.sourceOrderId,
        },
      },
      create: {
        tenantId: integration.tenantId,
        channelIntegrationId: integration.id,
        sourceOrderId: normalized.sourceOrderId,
        sourceOrderNumber: normalized.sourceOrderNumber,
        status: normalized.status,
        fulfillmentStatus: normalized.fulfillmentStatus,
        financialStatus: normalized.financialStatus,
        customerName: normalized.customerName,
        customerPhone: normalized.customerPhone,
        customerEmail: normalized.customerEmail,
        shippingAddress:
          normalized.shippingAddress == null
            ? Prisma.JsonNull
            : (normalized.shippingAddress as Prisma.InputJsonValue),
        totalPrice: normalized.totalPrice,
        currency: normalized.currency,
        amountUsd: normalizedMoney.amountUsd,
        amountTnd: normalizedMoney.amountTnd,
        fxRateUsed: normalizedMoney.fxRateUsed,
        lineItems: normalized.lineItems as unknown as Prisma.InputJsonValue,
        utmSource: marketingAndPayment.utmSource,
        utmMedium: marketingAndPayment.utmMedium,
        utmCampaign: marketingAndPayment.utmCampaign,
        paymentMethod: marketingAndPayment.paymentMethod,
        isCod: marketingAndPayment.isCod,
        fulfillmentConfigId: fulfillmentConfig?.id ?? null,
        fulfillmentActiveModesSnapshot: fulfillmentModesSnapshot,
        rawPayload: normalized.rawPayload as Prisma.InputJsonValue,
      },
      update: {
        sourceOrderNumber: normalized.sourceOrderNumber,
        status: normalized.status,
        fulfillmentStatus: normalized.fulfillmentStatus,
        financialStatus: normalized.financialStatus,
        customerName: normalized.customerName,
        customerPhone: normalized.customerPhone,
        customerEmail: normalized.customerEmail,
        shippingAddress:
          normalized.shippingAddress == null
            ? Prisma.JsonNull
            : (normalized.shippingAddress as Prisma.InputJsonValue),
        totalPrice: normalized.totalPrice,
        currency: normalized.currency,
        amountUsd: normalizedMoney.amountUsd,
        amountTnd: normalizedMoney.amountTnd,
        fxRateUsed: normalizedMoney.fxRateUsed,
        lineItems: normalized.lineItems as unknown as Prisma.InputJsonValue,
        utmSource: marketingAndPayment.utmSource,
        utmMedium: marketingAndPayment.utmMedium,
        utmCampaign: marketingAndPayment.utmCampaign,
        paymentMethod: marketingAndPayment.paymentMethod,
        isCod: marketingAndPayment.isCod,
        rawPayload: normalized.rawPayload as Prisma.InputJsonValue,
      },
    })

    await this.inventory.ensureChannelMappingsFromOrderLines(
      integration.tenantId,
      integration.type,
      normalized.lineItems,
    )

    if (!existing && channelType === 'SHOPIFY') {
      await this.fulfillmentCenterAutoRouting.safeEnqueueNewShopifyOrderForFulfillmentCenter(
        row.id,
        row.sourceOrderId,
        integration.tenantId,
        integration.id,
        integration.shopDomain ?? '',
        row.sourceOrderNumber,
      )
    }

    if (existing && existing.status !== row.status) {
      await this.orderLifecycle.safeOnOrderStatusChange(
        row.id,
        row.status,
        row.tenantId,
      )
    }

    const crmCustomer = await this.crm.upsertCustomerByPhone({
      tenantId: integration.tenantId,
      phone: row.customerPhone ?? null,
      name: row.customerName,
      email: row.customerEmail,
      orderDate: row.lastSeenAt,
    })

    const blacklist = crmCustomer?.status === 'BLACKLISTED'
    if (blacklist !== row.blacklistedCustomer) {
      await this.prisma.universalOrder.update({
        where: { id: row.id },
        data: { blacklistedCustomer: blacklist },
      })
    }

    return row
  }

  async syncOrders(
    integrationId: string,
    params: Record<string, string | number | boolean | null | undefined>,
  ): Promise<void> {
    const integration = await this.prisma.channelIntegration.findUnique({
      where: { id: integrationId },
      select: this.channelIntegrationAdapterSelect,
    })
    if (!integration) throw new UnauthorizedException('Integration not found')
    if (!this.integrationHasSyncCredentials(integration)) {
      throw new UnauthorizedException('Integration credentials missing')
    }
    await this.fx.ensureTodayRate('USD', 'TND')
    const adapter = this.resolveAdapter(integration.type)
    const rows = await adapter.fetchOrders(this.toIntegrationForAdapter(integration), params)
    for (const rawOrder of rows) {
      await this.ingestOrder(integration.id, rawOrder, integration.type, integration.tenantId)
    }
    const rate = await this.fx.getRate('USD', 'TND')
    const backfilled = await backfillTenantOrderCurrencies(
      this.prisma,
      integration.tenantId,
      rate,
    )
    if (backfilled > 0) {
      this.logger.log(
        `[FX] Backfilled ${backfilled} order(s) for tenant ${integration.tenantId} after sync`,
      )
    }
    await this.prisma.channelIntegration.update({
      where: { id: integration.id },
      data: { lastSyncAt: new Date() },
    })
  }

  async handleWebhook(
    channelType: ChannelType,
    payload: Record<string, unknown>,
    headers: Record<string, string | string[] | undefined>,
    tenantId: string,
    rawBody?: string | Buffer,
  ): Promise<void> {
    const adapter = this.resolveAdapter(channelType)
    let integration = await this.findIntegrationForWebhook(
      channelType,
      tenantId,
      headers,
    )
    if (!adapter.verifyWebhookSignature(payload, headers, integration, rawBody)) {
      throw new UnauthorizedException('Invalid webhook signature')
    }

    const webhookIdHeader =
      channelType === 'WOOCOMMERCE'
        ? headers['x-wc-webhook-delivery-id'] ?? headers['x-wc-webhook-id']
        : headers['x-shopify-webhook-id']
    const webhookId = (Array.isArray(webhookIdHeader) ? webhookIdHeader[0] : webhookIdHeader)?.trim()
    if (webhookId && this.webhookReplay.isDuplicate(webhookId)) {
      this.webhookReplay.logDuplicate(webhookId, channelType)
      return
    }
    if (webhookId) {
      this.webhookReplay.markProcessed(webhookId)
    }
    const result = await adapter.handleWebhook({ payload, headers })
    if (!result) return
    if (!integration) {
      integration = await this.findIntegrationForWebhook(channelType, tenantId, headers)
    }
    if (!integration) return
    await this.ingestOrder(
      result.integrationId ?? integration.id,
      result.order,
      channelType,
      tenantId,
    )
  }

  private async findIntegrationForWebhook(
    channelType: ChannelType,
    tenantId: string,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<{
    id: string
    tenantId: string
    webhookSecret: string | null
    shopDomain: string | null
  } | null> {
    if (channelType === 'WOOCOMMERCE') {
      const wcSourceHeader = headers['x-wc-webhook-source']
      const wcSource = (Array.isArray(wcSourceHeader) ? wcSourceHeader[0] : wcSourceHeader)?.trim()
      if (wcSource) {
        let normalizedSource: string
        try {
          normalizedSource = normalizeWooCommerceSiteUrl(wcSource)
        } catch {
          normalizedSource = wcSource.replace(/\/$/, '')
        }
        const candidates = await this.prisma.channelIntegration.findMany({
          where: { tenantId, type: 'WOOCOMMERCE', status: 'CONNECTED' },
          select: {
            id: true,
            tenantId: true,
            webhookSecret: true,
            shopDomain: true,
          },
        })
        const match = candidates.find((c) =>
          wooCommerceSiteUrlsMatch(c.shopDomain, normalizedSource),
        )
        if (match) return match
      }
      return this.prisma.channelIntegration.findFirst({
        where: { tenantId, type: 'WOOCOMMERCE', status: 'CONNECTED' },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          tenantId: true,
          webhookSecret: true,
          shopDomain: true,
        },
      })
    }

    const shopDomainHeader = headers['x-shopify-shop-domain']
    const shopDomain = (Array.isArray(shopDomainHeader) ? shopDomainHeader[0] : shopDomainHeader)
      ?.trim()
      .toLowerCase()
    return this.prisma.channelIntegration.findFirst({
      where: {
        tenantId,
        type: channelType,
        ...(shopDomain ? { shopDomain } : {}),
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        tenantId: true,
        webhookSecret: true,
        shopDomain: true,
      },
    })
  }
}
