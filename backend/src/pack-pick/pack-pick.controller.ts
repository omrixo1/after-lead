import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { ListPackPickOrdersDto } from './dto/list-pack-pick-orders.dto'
import { SetPackPickDeliveryModeDto } from './dto/set-pack-pick-delivery-mode.dto'
import { SetPackPickPreparationWarehouseDto } from './dto/set-pack-pick-preparation-warehouse.dto'
import {
  AssignDriverDto,
  CancelPackPickOrderDto,
  HandToCarrierDto,
  MarkDeliveredDto,
  MarkDeliveryFailedDto,
  MarkPackedDto,
  ScheduleDeliveryDto,
} from './dto/update-pack-pick-order.dto'
import { PackPickService } from './pack-pick.service'

@Controller('pack-pick')
@UseGuards(JwtAuthGuard)
export class PackPickController {
  constructor(private readonly packPick: PackPickService) {}

  @Get('has-active')
  hasActive(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantIdHint?: string) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.hasActiveOrders(tenantId).then((hasActive) => ({ hasActive }))
  }

  @Get('counts')
  counts(@Query() query: ListPackPickOrdersDto, @Req() req: { user: JwtPayloadUser }) {
    const tenantId = resolveRequestTenantId(req.user, query.tenantId)
    const restrictToAssignedDriver =
      Boolean(query.assignedToMe) && !req.user.isSuperAdmin
    return this.packPick.countByView(tenantId, {
      assignedDriverId: restrictToAssignedDriver ? req.user.sub : undefined,
      fulfillmentType: query.fulfillmentType,
      shopDomain: query.shopDomain?.trim() || undefined,
      warehouseId: query.warehouseId?.trim() || undefined,
    })
  }

  @Get()
  list(@Query() query: ListPackPickOrdersDto, @Req() req: { user: JwtPayloadUser }) {
    const tenantId = resolveRequestTenantId(req.user, query.tenantId)
    const restrictToAssignedDriver =
      Boolean(query.assignedToMe) && !req.user.isSuperAdmin
    return this.packPick.list(tenantId, query.view, {
      assignedDriverId: restrictToAssignedDriver ? req.user.sub : undefined,
      fulfillmentType: query.fulfillmentType,
      shopDomain: query.shopDomain?.trim() || undefined,
      warehouseId: query.warehouseId?.trim() || undefined,
      limit: query.limit,
      cursor: query.cursor?.trim() || undefined,
    })
  }

  @Get(':id/preparation-warehouses')
  preparationWarehouses(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.preparationWarehouseOptions(tenantId, id)
  }

  @Patch(':id/preparation-warehouse')
  setPreparationWarehouse(
    @Param('id') id: string,
    @Body() dto: SetPackPickPreparationWarehouseDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.setPreparationWarehouse(tenantId, id, dto.warehouseId)
  }

  @Patch(':id/packed')
  markPacked(
    @Param('id') id: string,
    @Body() dto: MarkPackedDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.markPacked(tenantId, id, req.user, dto)
  }

  @Patch(':id/delivery-mode')
  setDeliveryMode(
    @Param('id') id: string,
    @Body() dto: SetPackPickDeliveryModeDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.switchDeliveryMode(tenantId, id, dto.fulfillmentType, {
      carrierName: dto.carrierName,
    })
  }

  @Patch(':id/assign-driver')
  assignDriver(
    @Param('id') id: string,
    @Body() dto: AssignDriverDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.assignDriver(tenantId, id, dto)
  }

  @Patch(':id/out-for-delivery')
  markOutForDelivery(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.markOutForDelivery(tenantId, id)
  }

  @Patch(':id/delivered')
  markDelivered(
    @Param('id') id: string,
    @Body() dto: MarkDeliveredDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.markDelivered(tenantId, id, dto)
  }

  @Post(':id/delivery-failed')
  markDeliveryFailed(
    @Param('id') id: string,
    @Body() dto: MarkDeliveryFailedDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.markDeliveryFailed(tenantId, id, dto, req.user.sub)
  }

  @Patch(':id/scheduled')
  scheduleDelivery(
    @Param('id') id: string,
    @Body() dto: ScheduleDeliveryDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.scheduleDelivery(tenantId, id, dto)
  }

  @Patch(':id/ready-for-pickup')
  markReadyForPickup(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.markReadyForPickup(tenantId, id)
  }

  @Patch(':id/hand-to-carrier')
  handToCarrier(
    @Param('id') id: string,
    @Body() dto: HandToCarrierDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.handToCarrier(tenantId, id, dto)
  }

  @Patch(':id/cancel')
  cancel(
    @Param('id') id: string,
    @Body() dto: CancelPackPickOrderDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.packPick.cancel(tenantId, id, dto, {
      userId: req.user.sub,
      displayName: req.user.email.split('@')[0] || req.user.email,
    })
  }
}
