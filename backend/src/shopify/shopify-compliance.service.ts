import { Injectable, Logger } from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { CrmService } from '../crm/crm.service'
import { PrismaService } from '../prisma/prisma.service'

import { normalizeShopifyDomain } from './shopify-domain.util'

type ShopifyCustomerPayload = {
  id?: number | string
  email?: string | null
  phone?: string | null
}

@Injectable()
export class ShopifyComplianceService {
  private readonly logger = new Logger(ShopifyComplianceService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly crm: CrmService,
  ) {}

  /** GDPR customers/data_request — journaliser uniquement (pas de PII exportée ici). */
  async processCustomerDataRequest(
    ctx: { shopDomain: string; tenantId: string; integrationId: string },
    payload: Record<string, unknown>,
  ): Promise<void> {
    const customer = this.parseCustomer(payload.customer)
    const dataRequestId =
      payload.data_request &&
      typeof payload.data_request === 'object' &&
      payload.data_request !== null &&
      'id' in payload.data_request
        ? (payload.data_request as { id?: unknown }).id
        : undefined
    const ordersRequested = Array.isArray(payload.orders_requested)
      ? payload.orders_requested
      : []

    this.logger.log(
      `[GDPR] customers/data_request shop=${ctx.shopDomain} tenant=${ctx.tenantId} ` +
        `dataRequestId=${String(dataRequestId ?? '—')} customerId=${String(customer?.id ?? '—')} ` +
        `orders=${ordersRequested.length} email=${customer?.email ? '[redacted]' : '—'} ` +
        `phone=${customer?.phone ? '[redacted]' : '—'}`,
    )
  }

  /** GDPR customers/redact — supprime CRM + confirmations COD pour ce client. */
  async processCustomerRedact(
    ctx: { shopDomain: string; tenantId: string; integrationId: string },
    payload: Record<string, unknown>,
  ): Promise<void> {
    const shopDomain = normalizeShopifyDomain(ctx.shopDomain)
    const integrationId = await this.resolveIntegrationId(ctx.integrationId, shopDomain)
    const customer = this.parseCustomer(payload.customer)
    const orderIds = this.parseOrderIds(payload.orders_to_redact)

    const phones = this.collectPhoneVariants(customer?.phone)
    if (orderIds.length > 0 && integrationId) {
      const orders = await this.prisma.universalOrder.findMany({
        where: {
          channelIntegrationId: integrationId,
          sourceOrderId: { in: orderIds },
        },
        select: { customerPhone: true },
      })
      for (const o of orders) {
        if (o.customerPhone?.trim()) {
          for (const v of this.crm.phoneMatchVariants(o.customerPhone)) {
            phones.add(v)
          }
        }
      }
    }

    const codFilters: Prisma.CodOrderConfirmationWhereInput[] = []
    if (orderIds.length > 0) {
      codFilters.push({ orderId: { in: orderIds } })
    }
    if (phones.size > 0) {
      codFilters.push({ customerPhone: { in: [...phones] } })
    }

    let codDeleted = { count: 0 }
    if (codFilters.length > 0) {
      codDeleted = await this.prisma.codOrderConfirmation.deleteMany({
        where: {
          shopDomain,
          OR: codFilters,
        },
      })
    }

    let crmDeleted = 0
    for (const phone of phones) {
      const norm = this.crm.normalizePhone(phone)
      if (!norm) continue
      const res = await this.prisma.crmCustomer.deleteMany({
        where: { tenantId: ctx.tenantId, phone: norm },
      })
      crmDeleted += res.count
    }

    if (orderIds.length > 0 && integrationId) {
      await this.prisma.universalOrder.updateMany({
        where: {
          channelIntegrationId: integrationId,
          sourceOrderId: { in: orderIds },
        },
        data: {
          customerName: null,
          customerPhone: null,
          customerEmail: null,
          shippingAddress: Prisma.DbNull,
        },
      })
    }

    this.logger.log(
      `[GDPR] customers/redact shop=${shopDomain} codDeleted=${codDeleted.count} crmDeleted=${crmDeleted}`,
    )
  }

  /** GDPR shop/redact — purge des données liées à la boutique. */
  async processShopRedact(
    ctx: { shopDomain: string; tenantId: string; integrationId: string },
    payload: Record<string, unknown>,
  ): Promise<void> {
    const shopDomain = normalizeShopifyDomain(
      typeof payload.shop_domain === 'string' ? payload.shop_domain : ctx.shopDomain,
    )
    let integrationId = ctx.integrationId
    if (!integrationId) {
      const row = await this.prisma.channelIntegration.findFirst({
        where: { type: 'SHOPIFY', shopDomain },
        select: { id: true },
      })
      integrationId = row?.id ?? ''
    }
    if (!integrationId) {
      this.logger.warn(`[GDPR] shop/redact skipped — no integration for ${shopDomain}`)
      await this.disconnectShop(shopDomain, ctx.tenantId)
      return
    }
    await this.purgeShopData(ctx.tenantId, integrationId, shopDomain)
    this.logger.log(`[GDPR] shop/redact completed shop=${shopDomain}`)
  }

  /** app/uninstalled — désactive la boutique et stoppe la synchro. */
  async processAppUninstalled(
    ctx: { shopDomain: string; tenantId: string; integrationId: string },
    payload: Record<string, unknown>,
  ): Promise<void> {
    const shopDomain = normalizeShopifyDomain(ctx.shopDomain)
    const shopName =
      typeof payload.name === 'string' ? payload.name : shopDomain

    await this.disconnectShop(shopDomain, ctx.tenantId)

    this.logger.log(
      `[SHOPIFY] app/uninstalled shop=${shopDomain} name=${shopName} tenant=${ctx.tenantId}`,
    )
  }

  private async disconnectShop(shopDomain: string, tenantId: string): Promise<void> {
    await this.prisma.shopifyStore.updateMany({
      where: { shopDomain },
      data: { isActive: false },
    })
    await this.prisma.channelIntegration.updateMany({
      where: {
        tenantId,
        type: 'SHOPIFY',
        shopDomain,
      },
      data: {
        status: 'DISCONNECTED',
        accessToken: null,
        lastSyncAt: null,
      },
    })
  }

  private async purgeShopData(
    tenantId: string,
    integrationId: string,
    shopDomain: string,
  ): Promise<void> {
    const phonesToRedact = new Set<string>()

    const orders = await this.prisma.universalOrder.findMany({
      where: { channelIntegrationId: integrationId },
      select: { customerPhone: true },
    })
    for (const o of orders) {
      if (o.customerPhone?.trim()) {
        phonesToRedact.add(this.crm.normalizePhone(o.customerPhone))
      }
    }

    const codRows = await this.prisma.codOrderConfirmation.findMany({
      where: {
        OR: [{ shopDomain }, { channelIntegrationId: integrationId }],
      },
      select: { customerPhone: true },
    })
    for (const row of codRows) {
      if (row.customerPhone?.trim()) {
        phonesToRedact.add(this.crm.normalizePhone(row.customerPhone))
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.universalOrder.deleteMany({ where: { channelIntegrationId: integrationId } })
      await tx.codOrderConfirmation.deleteMany({
        where: {
          OR: [{ shopDomain }, { channelIntegrationId: integrationId }],
        },
      })
      await tx.manualCodOrder.deleteMany({ where: { shopDomain } })

      const mappingRows = await tx.channelProductMapping.findMany({
        where: { channelIntegrationId: integrationId },
        select: { inventoryItemId: true },
      })
      const inventoryItemIds = [...new Set(mappingRows.map((m) => m.inventoryItemId))]

      await tx.channelProductMapping.deleteMany({
        where: { channelIntegrationId: integrationId },
      })

      for (const itemId of inventoryItemIds) {
        const remaining = await tx.channelProductMapping.count({
          where: { inventoryItemId: itemId },
        })
        if (remaining === 0) {
          await tx.inventoryItem.delete({ where: { id: itemId } })
        }
      }

      await tx.fulfillmentConfig.deleteMany({
        where: { channelIntegrationId: integrationId },
      })

      const normalizedPhones = [...phonesToRedact].filter(Boolean)
      if (normalizedPhones.length > 0) {
        await tx.crmCustomer.deleteMany({
          where: { tenantId, phone: { in: normalizedPhones } },
        })
      }

      await tx.shopifyStore.updateMany({
        where: { shopDomain },
        data: { isActive: false },
      })
      await tx.channelIntegration.updateMany({
        where: { id: integrationId },
        data: {
          status: 'DISCONNECTED',
          accessToken: null,
          lastSyncAt: null,
        },
      })
    })
  }

  private parseCustomer(raw: unknown): ShopifyCustomerPayload | null {
    if (!raw || typeof raw !== 'object') return null
    const o = raw as Record<string, unknown>
    return {
      id: typeof o.id === 'number' || typeof o.id === 'string' ? o.id : undefined,
      email: typeof o.email === 'string' ? o.email : null,
      phone: typeof o.phone === 'string' ? o.phone : null,
    }
  }

  private parseOrderIds(raw: unknown): string[] {
    if (!Array.isArray(raw)) return []
    return raw.map((v) => String(v)).filter(Boolean)
  }

  private collectPhoneVariants(raw?: string | null): Set<string> {
    const out = new Set<string>()
    if (!raw?.trim()) return out
    for (const v of this.crm.phoneMatchVariants(raw)) {
      out.add(v)
    }
    const norm = this.crm.normalizePhone(raw)
    if (norm) out.add(norm)
    return out
  }

  private async resolveIntegrationId(
    integrationId: string,
    shopDomain: string,
  ): Promise<string | null> {
    if (integrationId) return integrationId
    const row = await this.prisma.channelIntegration.findFirst({
      where: { type: 'SHOPIFY', shopDomain },
      select: { id: true },
    })
    return row?.id ?? null
  }
}
