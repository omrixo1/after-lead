import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { CreateManualCodOrderDto } from './dto/create-manual-cod-order.dto'
import { ListCodOrdersTableDto } from './dto/list-cod-orders-table.dto'
import { UpsertCodConfirmationDto } from './dto/upsert-cod-confirmation.dto'
import { OrdersService } from './orders.service'

function shopAccess(req: { user: JwtPayloadUser }, tenantQuery?: string) {
  return {
    userId: req.user.sub,
    isSuperAdmin: req.user.isSuperAdmin,
    tenantId: resolveRequestTenantId(req.user, tenantQuery),
  }
}

/**
 * Chemins historiques `/shopify/*` encore appelés par le COD, la saisie manuelle
 * et le sélecteur de boutique. L’OAuth et le catalogue restent sur ShopifyController.
 */
@Controller('shopify')
@UseGuards(JwtAuthGuard)
export class OrdersShopifyController {
  constructor(private readonly orders: OrdersService) {}

  @Get('stores')
  listStores(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const access = shopAccess(req, tenantId)
    return this.orders.listStoresForUser(
      req.user.sub,
      req.user.isSuperAdmin,
      access.tenantId,
    )
  }

  @Get('cod-sources')
  listCodSources(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const access = shopAccess(req, tenantId)
    return this.orders.listCodSourcesForUser(
      req.user.sub,
      req.user.isSuperAdmin,
      access.tenantId,
    )
  }

  @Get('cod-orders-page')
  listCodOrdersTable(
    @Query() dto: ListCodOrdersTableDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.orders.listCodOrdersTablePage(dto, shopAccess(req, dto.tenantId))
  }

  @Post('orders/:universalOrderId/mark-fc-shipped')
  markFulfillmentCenterOrderShipped(
    @Param('universalOrderId') universalOrderId: string,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.orders.markFulfillmentCenterOrderShipped(universalOrderId, shopAccess(req))
  }

  @Get('cod-confirmations/preparation-warehouses')
  codPreparationWarehouseOptions(
    @Req() req: { user: JwtPayloadUser },
    @Query('shopDomain') shopDomain?: string,
    @Query('orderId') orderIdRaw?: string,
    @Query('tenantId') tenantId?: string,
  ) {
    const domain = (shopDomain || '').trim()
    if (!domain) throw new BadRequestException('shopDomain requis.')
    const orderId = Number.parseInt(String(orderIdRaw ?? ''), 10)
    if (!Number.isFinite(orderId)) throw new BadRequestException('orderId invalide.')
    return this.orders.codPreparationWarehouseOptions({
      shopDomain: domain,
      orderId,
      access: shopAccess(req, tenantId),
    })
  }

  @Get('cod-confirmations/stock-preview')
  previewCodConfirmationStock(
    @Req() req: { user: JwtPayloadUser },
    @Query('shopDomain') shopDomain?: string,
    @Query('orderId') orderIdRaw?: string,
    @Query('tenantId') tenantId?: string,
    @Query('deliveryUiOption') deliveryUiOptionRaw?: string,
    @Query('deliveryType') deliveryTypeRaw?: string,
  ) {
    const domain = (shopDomain || '').trim()
    if (!domain) throw new BadRequestException('shopDomain requis.')
    const orderId = Number.parseInt(String(orderIdRaw ?? ''), 10)
    if (!Number.isFinite(orderId)) throw new BadRequestException('orderId invalide.')
    const deliveryUiOption =
      deliveryUiOptionRaw === 'internal' ||
      deliveryUiOptionRaw === 'externe' ||
      deliveryUiOptionRaw === 'fulfillment'
        ? deliveryUiOptionRaw
        : undefined
    const deliveryType =
      deliveryTypeRaw === 'internal' || deliveryTypeRaw === 'shipper' ? deliveryTypeRaw : undefined
    return this.orders.previewCodConfirmationStock({
      shopDomain: domain,
      orderId,
      access: shopAccess(req, tenantId),
      deliveryUiOption,
      deliveryType,
    })
  }

  @Get('cod-confirmations')
  listCodConfirmations(
    @Req() req: { user: JwtPayloadUser },
    @Query('shopDomain') shopDomain?: string,
    @Query('orderIds') orderIdsRaw?: string,
    @Query('tenantId') tenantId?: string,
  ) {
    const domain = (shopDomain || '').trim()
    if (!domain) throw new BadRequestException('shopDomain requis.')
    const orderIds = (orderIdsRaw || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    return this.orders.listCodConfirmations(domain, orderIds, shopAccess(req, tenantId))
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('manual-cod-orders')
  createManualCodOrder(
    @Body() dto: CreateManualCodOrderDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    return this.orders.createManualCodOrder(
      dto,
      shopAccess(req, tenantId),
      req.user.sub,
      req.user.email.split('@')[0] || req.user.email,
    )
  }

  @Delete('manual-cod-orders')
  deleteManualCodOrder(
    @Query('shopDomain') shopDomain: string | undefined,
    @Query('syntheticOrderId') syntheticOrderIdRaw: string | undefined,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const domain = (shopDomain || '').trim()
    if (!domain) throw new BadRequestException('shopDomain requis.')
    const n = Number.parseInt(String(syntheticOrderIdRaw ?? ''), 10)
    if (!Number.isFinite(n)) throw new BadRequestException('syntheticOrderId invalide.')
    return this.orders.deleteManualCodOrder(domain, n, shopAccess(req, tenantId))
  }

  @Post('cod-confirmations')
  upsertCodConfirmation(
    @Body() dto: UpsertCodConfirmationDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    return this.orders.upsertCodConfirmation({
      shopDomain: dto.shopDomain,
      orderId: dto.orderId,
      status: dto.status,
      deliveryType: dto.deliveryType,
      internalDeliveryStatus: dto.internalDeliveryStatus,
      bumpCallAttempt: dto.bumpCallAttempt,
      customerName: dto.customerName,
      customerPhone: dto.customerPhone,
      secondaryPhone: dto.secondaryPhone,
      addressLine2: dto.addressLine2,
      notes: dto.notes,
      purchaseReason: dto.purchaseReason,
      scheduledCallAt: dto.scheduledCallAt,
      scheduledDeliveryAt: dto.scheduledDeliveryAt,
      deliveryAvailableFrom: dto.deliveryAvailableFrom,
      deliveryAvailableTo: dto.deliveryAvailableTo,
      deliveryAvailableNote: dto.deliveryAvailableNote,
      disqualifiedReasonSlug: dto.disqualifiedReasonSlug,
      updatedById: req.user.sub,
      updatedByName: req.user.email.split('@')[0] || req.user.email,
      access: shopAccess(req, tenantId),
      force: dto.force === true,
      deliveryUiOption: dto.deliveryUiOption,
      warehouseId: dto.warehouseId,
    })
  }
}
