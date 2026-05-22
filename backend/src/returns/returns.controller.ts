import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { ConfirmReturnReceivedDto } from './dto/confirm-return-received.dto'
import { ConfirmReturnsBulkDto } from './dto/confirm-returns-bulk.dto'
import { ListReturnsOrdersDto } from './dto/list-returns-orders.dto'
import { MarkReturnedDto } from './dto/mark-returned.dto'
import { ReturnsService } from './returns.service'

@Controller('returns')
@UseGuards(JwtAuthGuard)
export class ReturnsController {
  constructor(private readonly returns: ReturnsService) {}

  @Get('has-active')
  hasActive(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantIdHint?: string) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.returns.hasActiveReturns(tenantId).then((hasActive) => ({ hasActive }))
  }

  @Get('summary')
  summary(
    @Req() req: { user: JwtPayloadUser },
    @Query('shopDomain') shopDomain?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.returns.getSummary(tenantId, shopDomain, warehouseId)
  }

  @Get('orders')
  listOrders(
    @Query() query: ListReturnsOrdersDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.returns.listOrders(tenantId, query)
  }

  @Get('mark-returnable')
  markReturnable(
    @Query('shopDomain') shopDomain: string,
    @Query('search') search: string,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    const shop = shopDomain?.trim()
    if (!shop) {
      throw new BadRequestException('shopDomain requis.')
    }
    return this.returns.findMarkReturnable(tenantId, shop, search ?? '')
  }

  @Post('orders/confirm-received-bulk')
  confirmReceivedBulk(
    @Body() body: ConfirmReturnsBulkDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.returns.confirmReturnReceivedBulk(
      tenantId,
      body.orderIds,
      req.user.sub,
      body.condition,
    )
  }

  @Post('orders/:id/mark-returned')
  markReturned(
    @Param('id') id: string,
    @Body() body: MarkReturnedDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.returns.markAsReturned(tenantId, id, body.reason)
  }

  @Post('orders/:id/confirm-received')
  confirmReceived(
    @Param('id') id: string,
    @Body() body: ConfirmReturnReceivedDto,
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantIdHint?: string,
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.returns.confirmReturnReceived(tenantId, id, req.user.sub, body?.condition)
  }
}
