import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { ListCodOrdersTableDto } from './dto/list-cod-orders-table.dto'
import { UpsertCodConfirmationDto } from './dto/upsert-cod-confirmation.dto'
import { ShopifyService } from './shopify.service'

function shopAccess(req: { user: JwtPayloadUser }, tenantQuery?: string) {
  return {
    userId: req.user.sub,
    isSuperAdmin: req.user.isSuperAdmin,
    tenantId: resolveRequestTenantId(req.user, tenantQuery),
  }
}

/** Alias REST `/orders/*` pour le flux COD multi-canal (chemins `/shopify/*` conservés). */
@Controller('orders')
@UseGuards(JwtAuthGuard)
export class OrdersCodController {
  constructor(private readonly shopify: ShopifyService) {}

  @Get('cod-orders-page')
  listCodOrdersTable(
    @Query() dto: ListCodOrdersTableDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    return this.shopify.listCodOrdersTablePage(dto, shopAccess(req, dto.tenantId))
  }

  @Get('cod-confirmations/preparation-warehouses')
  codPreparationWarehouseOptions(
    @Req() req: { user: JwtPayloadUser },
    @Query('shopDomain') shopDomain?: string,
    @Query('orderId') orderIdRaw?: string,
    @Query('tenantId') tenantId?: string,
  ) {
    const domain = (shopDomain || '').trim()
    if (!domain) {
      throw new BadRequestException('shopDomain requis.')
    }
    const orderId = Number.parseInt(String(orderIdRaw ?? ''), 10)
    if (!Number.isFinite(orderId)) {
      throw new BadRequestException('orderId invalide.')
    }
    return this.shopify.codPreparationWarehouseOptions({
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
    if (!domain) {
      throw new BadRequestException('shopDomain requis.')
    }
    const orderId = Number.parseInt(String(orderIdRaw ?? ''), 10)
    if (!Number.isFinite(orderId)) {
      throw new BadRequestException('orderId invalide.')
    }
    const deliveryUiOption =
      deliveryUiOptionRaw === 'internal' ||
      deliveryUiOptionRaw === 'externe' ||
      deliveryUiOptionRaw === 'fulfillment'
        ? deliveryUiOptionRaw
        : undefined
    const deliveryType =
      deliveryTypeRaw === 'internal' || deliveryTypeRaw === 'shipper' ? deliveryTypeRaw : undefined
    return this.shopify.previewCodConfirmationStock({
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
    if (!domain) {
      throw new BadRequestException('shopDomain requis.')
    }
    const orderIds = (orderIdsRaw || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    return this.shopify.listCodConfirmations(domain, orderIds, shopAccess(req, tenantId))
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('cod-confirmations')
  upsertCodConfirmation(
    @Body() dto: UpsertCodConfirmationDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    return this.shopify.upsertCodConfirmation({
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
