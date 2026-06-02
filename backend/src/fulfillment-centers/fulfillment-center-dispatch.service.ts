import { Injectable, Logger } from '@nestjs/common'
import type { FulfillmentType, Prisma } from '@prisma/client'

import {
  extractOrderLinesFromStoredLineItemsJson,
  type OrderLineRef,
} from '../channels/order-line-refs'
import { PrismaService } from '../prisma/prisma.service'
import { ShipperApiClient } from './adapters/shipper-api.client'
import { FULFILLMENT_CENTER_PARTNER_IDS } from './fulfillment-center.constants'
import {
  FULFILLMENT_CENTER_ERROR_CODES,
  fulfillmentCenterBadRequest,
} from './fulfillment-center.errors'
import { FulfillmentCenterRegistry } from './fulfillment-center.registry'
import type {
  DispatchUniversalOrderContext,
  FulfillmentCenterCreateOrderLine,
} from './fulfillment-center.types'
import { UserFulfillmentPartnerCredentialsService } from './user-fulfillment-partner-credentials.service'

type UniversalOrderDispatchRow = {
  id: string
  tenantId: string
  channelIntegrationId: string
  sourceOrderId: string
  sourceOrderNumber: string | null
  customerName: string | null
  customerPhone: string | null
  shippingAddress: Prisma.JsonValue
  lineItems: Prisma.JsonValue
  totalPrice: number
  isCod: boolean
  fulfillmentCenterPartnerId: string | null
  fulfillmentCenterExternalOrderId: string | null
  channelIntegration: { shopDomain: string | null; name: string } | null
}

@Injectable()
export class FulfillmentCenterDispatchService {
  private readonly logger = new Logger(FulfillmentCenterDispatchService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: FulfillmentCenterRegistry,
    private readonly userCredentials: UserFulfillmentPartnerCredentialsService,
  ) {}

  /**
   * Envoie la commande au partenaire FC (Shipper, …) après confirmation COD.
   * Idempotent si déjà dispatchée avec succès.
   */
  async dispatchAfterCodConfirm(args: {
    universalOrderId: string
    partnerId: string
    fulfillmentCenterConfirmationMode: string | null
    /** Compte qui confirme la COD (clé API utilisateur). */
    actingUserId?: string | null
    ctx: DispatchUniversalOrderContext
  }): Promise<{ externalOrderId: string; partnerId: string }> {
    const partnerId = args.partnerId.trim()
    const adapter = this.registry.resolve(partnerId)
    if (!adapter) {
      throw fulfillmentCenterBadRequest(
        FULFILLMENT_CENTER_ERROR_CODES.PARTNER_UNSUPPORTED,
        `Partenaire fulfillment center non pris en charge: ${partnerId}`,
      )
    }

    const order = await this.prisma.universalOrder.findUnique({
      where: { id: args.universalOrderId },
      select: {
        id: true,
        tenantId: true,
        channelIntegrationId: true,
        sourceOrderId: true,
        sourceOrderNumber: true,
        customerName: true,
        customerPhone: true,
        shippingAddress: true,
        lineItems: true,
        totalPrice: true,
        isCod: true,
        fulfillmentCenterPartnerId: true,
        fulfillmentCenterExternalOrderId: true,
        channelIntegration: { select: { shopDomain: true, name: true } },
      },
    })
    if (!order) {
      throw fulfillmentCenterBadRequest(
        FULFILLMENT_CENTER_ERROR_CODES.DISPATCH_FAILED,
        'Commande introuvable pour envoi fulfillment center.',
      )
    }

    if (order.fulfillmentCenterExternalOrderId?.trim()) {
      return {
        externalOrderId: order.fulfillmentCenterExternalOrderId.trim(),
        partnerId: order.fulfillmentCenterPartnerId?.trim() || partnerId,
      }
    }

    const creds = await this.loadCredentials({
      tenantId: order.tenantId,
      channelIntegrationId: order.channelIntegrationId,
      partnerId,
      actingUserId: args.actingUserId,
    })
    const lines = await this.resolveOrderLines(order, creds.apiKey, creds.apiBaseUrl, partnerId)
    const addr = this.parseShippingAddress(order)
    const phones = this.resolvePhones(order, addr.phone)
    const withConfirmation =
      args.fulfillmentCenterConfirmationMode === 'FULFILLMENT_CENTER'

    const externalRef = args.ctx.orderNumber?.trim() || order.sourceOrderNumber?.trim() || order.sourceOrderId
    const externalUrl = this.buildExternalOrderUrl(args.ctx)

    try {
      const result = await adapter.createOrder({
        partnerId,
        credentials: creds,
        recipientName: addr.name,
        phone1: phones.primary,
        phone2: phones.secondary,
        address1: addr.address1,
        address2: addr.address2,
        division1: addr.division1,
        division2: addr.division2,
        countryCode: addr.country,
        lines,
        isCod: order.isCod,
        shippingTotal: 0,
        autoFulfill: true,
        withConfirmation,
        storeName:
          order.channelIntegration?.name?.trim() ||
          order.channelIntegration?.shopDomain?.trim() ||
          args.ctx.shopDomain,
        externalOrderId: externalRef,
        externalOrderUrl: externalUrl,
      })

      await this.prisma.universalOrder.update({
        where: { id: order.id },
        data: {
          fulfillmentCenterPartnerId: partnerId,
          fulfillmentCenterExternalOrderId: result.externalOrderId,
          fulfillmentCenterDispatchedAt: new Date(),
          fulfillmentCenterDispatchError: null,
        },
      })

      this.logger.log(
        `FC dispatch OK universalOrderId=${order.id} partner=${partnerId} externalId=${result.externalOrderId}`,
      )
      return { externalOrderId: result.externalOrderId, partnerId }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      await this.prisma.universalOrder.update({
        where: { id: order.id },
        data: { fulfillmentCenterDispatchError: message.slice(0, 2000) },
      })
      throw fulfillmentCenterBadRequest(
        FULFILLMENT_CENTER_ERROR_CODES.DISPATCH_FAILED,
        `Envoi au fulfillment center impossible: ${message}`,
      )
    }
  }

  private async loadCredentials(args: {
    tenantId: string
    channelIntegrationId: string
    partnerId: string
    actingUserId?: string | null
  }): Promise<{ apiKey: string; apiBaseUrl: string | null }> {
    const cfg = await this.prisma.fulfillmentConfig.findUnique({
      where: { channelIntegrationId: args.channelIntegrationId },
      select: { fcApiKey: true, fcApiUrl: true },
    })
    const legacy = {
      legacyConfigApiKey: cfg?.fcApiKey,
      legacyConfigApiBaseUrl: cfg?.fcApiUrl,
    }
    const secrets = args.actingUserId?.trim()
      ? await this.userCredentials.resolveSecretsForDispatch({
          actingUserId: args.actingUserId.trim(),
          tenantId: args.tenantId,
          partnerId: args.partnerId,
          ...legacy,
        })
      : await this.userCredentials.resolveSecretsForTenant({
          tenantId: args.tenantId,
          partnerId: args.partnerId,
          ...legacy,
        })
    return { apiKey: secrets.apiKey, apiBaseUrl: secrets.apiBaseUrl }
  }

  private async resolveOrderLines(
    order: UniversalOrderDispatchRow,
    apiKey: string,
    apiBaseUrl: string | null,
    partnerId: string,
  ): Promise<FulfillmentCenterCreateOrderLine[]> {
    const refs: OrderLineRef[] = extractOrderLinesFromStoredLineItemsJson(order.lineItems)
    if (refs.length === 0) {
      throw fulfillmentCenterBadRequest(
        FULFILLMENT_CENTER_ERROR_CODES.DISPATCH_FAILED,
        'Aucune ligne produit sur la commande.',
      )
    }

    const mappings = await this.prisma.channelProductMapping.findMany({
      where: {
        tenantId: order.tenantId,
        channelIntegrationId: order.channelIntegrationId,
        isActive: true,
        sourceVariantId: { in: refs.map((r) => r.sourceVariantId) },
      },
      select: {
        sourceVariantId: true,
        fulfillmentPartnerProductId: true,
        channelSku: true,
        inventoryItem: { select: { sku: true } },
      },
    })
    const mappingByVariant = new Map(
      mappings.map((m) => [m.sourceVariantId, m] as const),
    )

    const shipperClient =
      partnerId === FULFILLMENT_CENTER_PARTNER_IDS.SHIPPER
        ? new ShipperApiClient(apiKey, apiBaseUrl ?? undefined)
        : null

    const lines: FulfillmentCenterCreateOrderLine[] = []
    const missing: string[] = []

    for (const ref of refs) {
      const map = mappingByVariant.get(ref.sourceVariantId)
      let partnerProductId = map?.fulfillmentPartnerProductId?.trim() || ''
      const sku =
        ref.sku?.trim() ||
        map?.channelSku?.trim() ||
        map?.inventoryItem?.sku?.trim() ||
        ''

      if (!partnerProductId && shipperClient && sku) {
        partnerProductId = (await shipperClient.findProductUuidBySku(sku)) ?? ''
      }

      if (!partnerProductId) {
        missing.push(sku || ref.sourceVariantId)
        continue
      }
      lines.push({
        partnerProductId,
        quantity: ref.quantity,
      })
    }

    if (lines.length === 0) {
      throw fulfillmentCenterBadRequest(
        FULFILLMENT_CENTER_ERROR_CODES.PRODUCT_MAPPING_MISSING,
        `Aucun produit Shipper mappé pour cette commande. Configurez « fulfillmentPartnerProductId » sur les liaisons inventaire ou des SKU reconnus par Shipper. Manquants: ${missing.join(', ')}`,
      )
    }

    if (missing.length > 0) {
      this.logger.warn(
        `FC dispatch partial mapping universalOrderId=${order.id} missing=${missing.join(',')}`,
      )
    }

    return lines
  }

  private parseShippingAddress(order: UniversalOrderDispatchRow): {
    name: string
    address1: string
    address2: string | null
    division1: string | null
    division2: string | null
    country: string
    phone: string | null
  } {
    const raw = order.shippingAddress
    const addr =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : {}

    const first =
      typeof addr.first_name === 'string' ? addr.first_name.trim() : ''
    const last = typeof addr.last_name === 'string' ? addr.last_name.trim() : ''
    const name =
      order.customerName?.trim() ||
      `${first} ${last}`.trim() ||
      'Client'
    const address1 =
      typeof addr.address1 === 'string' && addr.address1.trim()
        ? addr.address1.trim()
        : ''
    if (!address1) {
      throw fulfillmentCenterBadRequest(
        FULFILLMENT_CENTER_ERROR_CODES.ADDRESS_INCOMPLETE,
        'Adresse de livraison incomplète (address1 requis pour Shipper).',
      )
    }

    const province =
      typeof addr.province === 'string' && addr.province.trim()
        ? addr.province.trim()
        : null
    const city =
      typeof addr.city === 'string' && addr.city.trim() ? addr.city.trim() : null
    const country =
      typeof addr.country_code === 'string' && addr.country_code.trim()
        ? addr.country_code.trim()
        : typeof addr.country === 'string' && addr.country.trim()
          ? addr.country.trim().slice(0, 2).toUpperCase()
          : 'TN'

    const phone =
      typeof addr.phone === 'string' && addr.phone.trim()
        ? addr.phone.trim()
        : order.customerPhone?.trim() || null

    return {
      name,
      address1,
      address2:
        typeof addr.address2 === 'string' && addr.address2.trim()
          ? addr.address2.trim()
          : null,
      division1: province || city,
      division2: province && city ? city : null,
      country: country.length === 2 ? country : 'TN',
      phone,
    }
  }

  private resolvePhones(
    order: UniversalOrderDispatchRow,
    addressPhone: string | null,
  ): { primary: string; secondary: string | null } {
    const raw = (addressPhone || order.customerPhone || '').trim()
    if (!raw) {
      throw fulfillmentCenterBadRequest(
        FULFILLMENT_CENTER_ERROR_CODES.ADDRESS_INCOMPLETE,
        'Numéro de téléphone client requis pour Shipper.',
      )
    }
    let p = raw.replace(/\s+/g, '')
    if (p.startsWith('+216')) p = p.slice(4)
    else if (p.startsWith('00216')) p = p.slice(5)
    if (p.startsWith('0')) p = p.slice(1)
    if (!/^\d{8,12}$/.test(p)) {
      throw fulfillmentCenterBadRequest(
        FULFILLMENT_CENTER_ERROR_CODES.ADDRESS_INCOMPLETE,
        'Numéro de téléphone invalide pour Shipper.',
      )
    }
    return { primary: p, secondary: null }
  }

  private buildExternalOrderUrl(ctx: DispatchUniversalOrderContext): string | null {
    const domain = ctx.shopDomain.trim()
    if (!domain || ctx.shopifyOrderId <= 0) return null
    return `https://${domain}/admin/orders/${ctx.shopifyOrderId}`
  }

  /** Ingestion Shopify automatique (confirmation par le FC, pas l’équipe interne). */
  async tryAutoDispatchNewShopifyOrder(args: {
    universalOrderId: string
    tenantId: string
    channelIntegrationId: string
    partnerId: string
    fulfillmentCenterConfirmationMode: string | null
    shopDomain: string
    sourceOrderId: string
    sourceOrderNumber: string | null
    actingUserId?: string | null
  }): Promise<void> {
    if (args.fulfillmentCenterConfirmationMode !== 'FULFILLMENT_CENTER') return
    const shopifyOrderId = Number.parseInt(args.sourceOrderId, 10)
    if (!Number.isFinite(shopifyOrderId)) return
    try {
      await this.dispatchAfterCodConfirm({
        universalOrderId: args.universalOrderId,
        partnerId: args.partnerId,
        fulfillmentCenterConfirmationMode: args.fulfillmentCenterConfirmationMode,
        actingUserId: args.actingUserId,
        ctx: {
          tenantId: args.tenantId,
          channelIntegrationId: args.channelIntegrationId,
          shopDomain: args.shopDomain,
          shopifyOrderId,
          orderNumber: args.sourceOrderNumber,
        },
      })
    } catch (e) {
      this.logger.warn(
        `FC auto-dispatch failed universalOrderId=${args.universalOrderId}: ${
          e instanceof Error ? e.message : String(e)
        }`,
      )
    }
  }
}

export function shouldDispatchFulfillmentCenterOnCodConfirm(
  executionType: FulfillmentType | null | undefined,
  partnerId: string | null | undefined,
): boolean {
  return executionType === 'FULFILLMENT_CENTER' && Boolean(partnerId?.trim())
}
