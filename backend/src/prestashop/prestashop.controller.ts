import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import {
  ConnectPrestaShopDto,
  DisconnectPrestaShopDto,
} from './dto/connect-prestashop.dto'
import { PrestaShopService } from './prestashop.service'

@Controller('prestashop')
@UseGuards(JwtAuthGuard)
export class PrestaShopController {
  constructor(private readonly prestashop: PrestaShopService) {}

  @Get('status')
  getStatus(@Req() req: { user: JwtPayloadUser }) {
    const tenantId = resolveRequestTenantId(req.user)
    return this.prestashop.getStatus(tenantId)
  }

  @Post('connect')
  connect(@Req() req: { user: JwtPayloadUser }, @Body() dto: ConnectPrestaShopDto) {
    const tenantId = resolveRequestTenantId(req.user)
    return this.prestashop.connect(tenantId, {
      siteUrl: dto.siteUrl,
      apiKey: dto.apiKey,
    })
  }

  @Post('disconnect')
  disconnect(@Req() req: { user: JwtPayloadUser }, @Body() dto: DisconnectPrestaShopDto) {
    const tenantId = resolveRequestTenantId(req.user)
    return this.prestashop.disconnect(tenantId, dto.integrationId)
  }
}
