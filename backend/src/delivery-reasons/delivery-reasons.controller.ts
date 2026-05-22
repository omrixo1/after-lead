import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { DeliveryReasonsService } from './delivery-reasons.service'
import { CreateDeliveryReasonDto, UpdateDeliveryReasonDto } from './dto/delivery-reason.dto'

@Controller('delivery-reasons')
@UseGuards(JwtAuthGuard)
export class DeliveryReasonsController {
  constructor(private readonly deliveryReasons: DeliveryReasonsService) {}

  @Get()
  list(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId?: string) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.deliveryReasons.list(t)
  }

  @Post()
  create(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: CreateDeliveryReasonDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.deliveryReasons.create(t, dto.label, req.user.sub)
  }

  @Patch(':id')
  @UseGuards(SuperAdminGuard)
  update(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: UpdateDeliveryReasonDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.deliveryReasons.update(t, id, dto.label)
  }

  @Delete(':id')
  @UseGuards(SuperAdminGuard)
  remove(
    @Param('id') id: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.deliveryReasons.remove(t, id)
  }
}
