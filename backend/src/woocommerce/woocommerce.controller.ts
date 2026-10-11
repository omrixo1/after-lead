import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import {
  ConnectWooCommerceDto,
  DisconnectWooCommerceDto,
} from './dto/connect-woocommerce.dto'
import { WooCommerceService } from './woocommerce.service'

@Controller('woocommerce')
@UseGuards(JwtAuthGuard)
export class WooCommerceController {
  constructor(private readonly woo: WooCommerceService) {}

  @Get('status')
  getStatus(@Req() req: { user: JwtPayloadUser }) {
    const tenantId = resolveRequestTenantId(req.user)
    return this.woo.getStatus(tenantId)
  }

  @Post('connect')
  connect(@Req() req: { user: JwtPayloadUser }, @Body() dto: ConnectWooCommerceDto) {
    const tenantId = resolveRequestTenantId(req.user)
    return this.woo.connect(tenantId, {
      siteUrl: dto.siteUrl,
      consumerKey: dto.consumerKey,
      consumerSecret: dto.consumerSecret,
    })
  }

  @Post('disconnect')
  disconnect(@Req() req: { user: JwtPayloadUser }, @Body() dto: DisconnectWooCommerceDto) {
    const tenantId = resolveRequestTenantId(req.user)
    return this.woo.disconnect(tenantId, dto.integrationId)
  }
}
