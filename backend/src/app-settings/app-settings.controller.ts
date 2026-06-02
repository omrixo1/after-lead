import {
  Body,
  Controller,
  Delete,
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
import { SuperAdminGuard } from '../common/guards/super-admin.guard'

import { AppSettingsService } from './app-settings.service'
import { DeveloperApiCredentialService } from '../developer-api/developer-api-credential.service'
import { PatchCodSettingsDto } from './dto/patch-cod-settings.dto'
import { PatchFulfillmentSettingsDto } from './dto/patch-fulfillment-settings.dto'
import { PatchShopifyOAuthSettingsDto } from './dto/patch-shopify-oauth-settings.dto'
import { CreateDeveloperApiCredentialDto } from './dto/create-developer-api-credential.dto'

// Guards: JwtAuthGuard + TenantGuard
// All endpoints scoped by req.user.tenantId

@Controller('app-settings')
@UseGuards(JwtAuthGuard)
export class AppSettingsController {
  constructor(
    private readonly appSettings: AppSettingsService,
    private readonly developerApiCredentials: DeveloperApiCredentialService,
  ) {}

  /** Lecture pour tout utilisateur connecté (filtre du menu Marquer). La modification reste super-admin. */
  @Get('cod')
  getCodSettings(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.appSettings.getCodSettings(t)
  }

  @Patch('cod')
  @UseGuards(SuperAdminGuard)
  patchCodSettings(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: PatchCodSettingsDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.appSettings.updateCodSettings(t, dto)
  }

  @Get('shopify-oauth')
  @UseGuards(SuperAdminGuard)
  getShopifyOAuthSettings(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.appSettings.getShopifyOAuthSettings(t)
  }

  @Patch('shopify-oauth')
  @UseGuards(SuperAdminGuard)
  patchShopifyOAuthSettings(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: PatchShopifyOAuthSettingsDto,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.appSettings.updateShopifyOAuthSettings(t, dto)
  }

  @Get('fulfillment/impact')
  getFulfillmentChangeImpact(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('channelIntegrationId') channelIntegrationId?: string,
    @Query('mode') mode?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    const modeFilter =
      mode === 'FULFILLMENT_CENTER' ||
      mode === 'LIVRAISON_EXTERNE' ||
      mode === 'LIVRAISON_INTERNE'
        ? mode
        : undefined
    return this.appSettings.getFulfillmentChangeImpact(t, channelIntegrationId, modeFilter)
  }

  @Get('fulfillment')
  getFulfillmentSettings(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
    @Query('channelIntegrationId') channelIntegrationId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.appSettings.getFulfillmentSettings(t, channelIntegrationId)
  }

  @Patch('fulfillment')
  @UseGuards(SuperAdminGuard)
  patchFulfillmentSettings(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Body() dto: PatchFulfillmentSettingsDto,
    @Query('channelIntegrationId') channelIntegrationId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.appSettings.updateFulfillmentSettings(t, dto, channelIntegrationId)
  }

  @Delete('fulfillment')
  @UseGuards(SuperAdminGuard)
  deleteFulfillmentSettings(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Query('channelIntegrationId') channelIntegrationId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.appSettings.deleteFulfillmentSettings(t, channelIntegrationId)
  }

  @Get('fulfillment/all')
  getFulfillmentSettingsForAllStores(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.appSettings.listFulfillmentSettingsForTenant(t)
  }

  @Get('developer-api-credentials')
  @UseGuards(SuperAdminGuard)
  getDeveloperApiCredentials(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.developerApiCredentials.listForTenant(t)
  }

  @Post('developer-api-credentials')
  @UseGuards(SuperAdminGuard)
  createDeveloperApiCredential(
    @Req() req: { user: JwtPayloadUser },
    @Body() dto: CreateDeveloperApiCredentialDto,
    @Query('tenantId') tenantId?: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.developerApiCredentials.createForTenant({
      tenantId: t,
      name: dto.name,
    })
  }

  @Delete('developer-api-credentials/:id')
  @UseGuards(SuperAdminGuard)
  deleteDeveloperApiCredential(
    @Req() req: { user: JwtPayloadUser },
    @Query('tenantId') tenantId: string | undefined,
    @Param('id') id: string,
  ) {
    const t = resolveRequestTenantId(req.user, tenantId)
    return this.developerApiCredentials.deleteForTenant(t, id)
  }
}
