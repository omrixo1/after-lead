import { BadRequestException, Injectable } from '@nestjs/common'
import type { ChannelType, UniversalOrder } from '@prisma/client'

import { ChannelService } from '../channels/channel.service'
import type { ChannelCatalogVariant } from '../channels/base-channel.adapter'
import { InventoryService } from '../inventory/inventory.service'
import { PrismaService } from '../prisma/prisma.service'

import { ConnectApiException } from './connect-api.exception'
import { API_CHANNEL_SHOP_DOMAIN } from './connect-api.constants'
import type { UpsertConnectOrderDto } from './dto/connect-order.dto'
import type { UpsertConnectProductsDto } from './dto/connect-product.dto'

@Injectable()
export class ConnectApiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly channelService: ChannelService,
    private readonly inventory: InventoryService,
  ) {}

  async ensureApiIntegration(tenantId: string): Promise<{ id: string; type: ChannelType }> {
    const tid = tenantId.trim()
    const row = await this.prisma.channelIntegration.upsert({
      where: {
        tenantId_type_shopDomain: {
          tenantId: tid,
          type: 'API',
          shopDomain: API_CHANNEL_SHOP_DOMAIN,
        },
      },
      create: {
        tenantId: tid,
        type: 'API',
        shopDomain: API_CHANNEL_SHOP_DOMAIN,
        name: 'Boutique API',
        status: 'CONNECTED',
      },
      update: {
        status: 'CONNECTED',
      },
      select: { id: true, type: true },
    })
    return row
  }

  async upsertOrder(tenantId: string, dto: UpsertConnectOrderDto): Promise<UniversalOrder> {
    const integration = await this.ensureApiIntegration(tenantId)
    const rawOrder = {
      id: dto.id,
      orderNumber: dto.orderNumber,
      status: dto.status,
      fulfillmentStatus: dto.fulfillmentStatus,
      financialStatus: dto.financialStatus,
      customerName: dto.customerName,
      customerPhone: dto.customerPhone,
      customerEmail: dto.customerEmail,
      shippingAddress: dto.shippingAddress,
      totalPrice: dto.totalPrice,
      shippingTotal: dto.shippingTotal,
      currency: dto.currency,
      paymentMethod: dto.paymentMethod,
      isCod: dto.isCod,
      autoFulfill: dto.autoFulfill,
      withConfirmation: dto.withConfirmation,
      storeName: dto.storeName,
      externalOrderUrl: dto.externalOrderUrl,
      utmSource: dto.utmSource,
      utmMedium: dto.utmMedium,
      utmCampaign: dto.utmCampaign,
      createdAt: dto.createdAt,
      updatedAt: dto.updatedAt,
      lineItems: dto.lineItems.map((line) => ({
        name: line.name,
        quantity: line.quantity,
        sourceVariantId: line.sourceVariantId,
        sourceProductId: line.sourceProductId,
        sku: line.sku,
        price: line.price,
      })),
    }
    try {
      return await this.channelService.ingestOrder(
        integration.id,
        rawOrder,
        integration.type,
        tenantId,
      )
    } catch (err) {
      if (err instanceof BadRequestException) {
        const resp = err.getResponse()
        const msg =
          typeof resp === 'string'
            ? resp
            : typeof resp === 'object' && resp && 'message' in resp
              ? String((resp as { message: unknown }).message)
              : err.message
        throw new ConnectApiException('CONNECT_ORDER_REJECTED', msg)
      }
      throw err
    }
  }

  async upsertProducts(
    tenantId: string,
    dto: UpsertConnectProductsDto,
  ): Promise<{ synced: number; created: number; updated: number }> {
    const integration = await this.ensureApiIntegration(tenantId)
    const variants: ChannelCatalogVariant[] = dto.products.map((p) => ({
      sourceVariantId: p.sourceVariantId.trim(),
      sourceProductId: p.sourceProductId?.trim() ?? null,
      channelSku: p.sku?.trim() ?? null,
      name: p.name.trim(),
      price: p.price ?? null,
      inventoryQuantity: p.inventoryQuantity ?? null,
    }))
    const result = await this.inventory.importCatalogVariantsForIntegration(
      tenantId,
      integration.id,
      variants,
    )
    await this.prisma.channelIntegration.update({
      where: { id: integration.id },
      data: { lastSyncAt: new Date() },
    })
    return result
  }
}
