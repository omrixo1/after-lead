import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import type { Response } from 'express'
import { SkipThrottle } from '@nestjs/throttler'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { Public } from '../common/decorators/public.decorator'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { MetaSignedRequestDto } from './dto/meta-signed-request.dto'
import { SelectMetaAccountDto } from './dto/select-meta-account.dto'
import { MetaService } from './meta.service'

function tenantFromReq(req: { user: JwtPayloadUser }, tenantQuery?: string) {
  return resolveRequestTenantId(req.user, tenantQuery)
}

@Controller('meta')
export class MetaController {
  constructor(private readonly meta: MetaService) {}

  @Get('auth-url')
  @UseGuards(JwtAuthGuard)
  authUrl(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId?: string) {
    const tid = tenantFromReq(req, tenantId)
    return this.meta.buildAuthUrl(tid)
  }

  @Public()
  @Get('callback')
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Res() res: Response,
  ) {
    const redirectUrl = await this.meta.handleOAuthCallback(code, state)
    return res.redirect(redirectUrl)
  }

  @Public()
  @SkipThrottle()
  @Post('deauthorize')
  async deauthorize(@Body() dto: MetaSignedRequestDto) {
    await this.meta.handleDeauthorizeSignedRequest(dto.signed_request)
    return { ok: true }
  }

  @Public()
  @SkipThrottle()
  @Post('data-deletion')
  @Post('gdpr/deletion')
  async dataDeletion(@Body() dto: MetaSignedRequestDto) {
    return this.meta.handleDataDeletionSignedRequest(dto.signed_request)
  }

  @Get('status')
  @UseGuards(JwtAuthGuard)
  status(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId?: string) {
    return this.meta.getStatus(tenantFromReq(req, tenantId))
  }

  @Get('ad-accounts')
  @UseGuards(JwtAuthGuard)
  adAccounts(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId?: string) {
    return this.meta.listAdAccounts(tenantFromReq(req, tenantId))
  }

  @Post('select-account')
  @UseGuards(JwtAuthGuard)
  selectAccount(
    @Req() req: { user: JwtPayloadUser },
    @Body() dto: SelectMetaAccountDto,
    @Query('tenantId') tenantId?: string,
  ) {
    return this.meta.selectAccount(tenantFromReq(req, tenantId), dto)
  }

  @Post('refresh-token')
  @UseGuards(JwtAuthGuard)
  refreshToken(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId?: string) {
    return this.meta.refreshToken(tenantFromReq(req, tenantId))
  }

  @Delete('disconnect')
  @UseGuards(JwtAuthGuard)
  disconnect(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId?: string) {
    return this.meta.disconnect(tenantFromReq(req, tenantId))
  }

  @Get('metrics/summary')
  @UseGuards(JwtAuthGuard)
  metricsSummary(
    @Req() req: { user: JwtPayloadUser },
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('reportingCurrency') reportingCurrency?: 'USD' | 'TND',
    @Query('tenantId') tenantId?: string,
  ) {
    return this.meta.getMetricsSummary(
      tenantFromReq(req, tenantId),
      from,
      to,
      reportingCurrency === 'USD' ? 'USD' : 'TND',
    )
  }

  @Get('metrics/campaigns')
  @UseGuards(JwtAuthGuard)
  metricsCampaigns(
    @Req() req: { user: JwtPayloadUser },
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('tenantId') tenantId?: string,
  ) {
    return this.meta.getMetricsCampaigns(tenantFromReq(req, tenantId), from, to)
  }

  /** Distinct campaigns with spend in period (dashboard filter). */
  @Get('campaigns')
  @UseGuards(JwtAuthGuard)
  listCampaigns(
    @Req() req: { user: JwtPayloadUser },
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('reportingCurrency') reportingCurrency?: 'USD' | 'TND',
    @Query('tenantId') tenantId?: string,
  ) {
    return this.meta.listCampaignsForFilter(
      tenantFromReq(req, tenantId),
      from,
      to,
      reportingCurrency === 'USD' ? 'USD' : 'TND',
    )
  }

  /** Ad sets — requires Meta ad-set level sync (not yet enabled). */
  @Get('adsets')
  @UseGuards(JwtAuthGuard)
  listAdsets(
    @Query('campaignId') _campaignId: string | undefined,
    @Query('from') _from: string | undefined,
    @Query('to') _to: string | undefined,
  ) {
    return []
  }

  @Get('metrics/cross-reference')
  @UseGuards(JwtAuthGuard)
  metricsCrossReference(
    @Req() req: { user: JwtPayloadUser },
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('tenantId') tenantId?: string,
  ) {
    return this.meta.getMetricsCrossReference(tenantFromReq(req, tenantId), from, to)
  }

  @Post('sync/manual')
  @UseGuards(JwtAuthGuard)
  manualSync(@Req() req: { user: JwtPayloadUser }, @Query('tenantId') tenantId?: string) {
    return this.meta.manualSync(tenantFromReq(req, tenantId))
  }
}
