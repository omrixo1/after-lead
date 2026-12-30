import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import {
  callMetaSchema,
  mobileLoginSchema,
  mobileRefreshSchema,
  offlineMutationSchema,
  pushRegisterSchema,
  scanResolveBodySchema,
  setMobilePinSchema,
} from '@afterlead/shared'
import type { Request, Response } from 'express'
import { MembershipRole } from '@prisma/client'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { Public } from '../common/decorators/public.decorator'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { getClientIp } from '../common/http/client-ip.util'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { TurnstileService } from '../auth/turnstile.service'

import { IdempotencyService } from './idempotency.service'
import { MobileAuthService } from './mobile-auth.service'
import { MobileCallMetaService } from './mobile-call-meta.service'
import { MobileConfigService } from './mobile-config.service'
import { MobilePushService } from './mobile-push.service'
import { MobileScanService } from './mobile-scan.service'
import { MobileSyncService } from './mobile-sync.service'
import { WarehouseLayoutService } from '../inventory/warehouse-layout.service'
import { WarehouseAccessService } from '../inventory/warehouse-access.service'
import { WmsStructureService } from '../inventory/wms-structure.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const STAFF = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
  MembershipRole.PREPARATEUR,
] as const

@Controller('v1')
export class MobileController {
  constructor(
    private readonly authMobile: MobileAuthService,
    private readonly scan: MobileScanService,
    private readonly sync: MobileSyncService,
    private readonly push: MobilePushService,
    private readonly callMetaSvc: MobileCallMetaService,
    private readonly config: MobileConfigService,
    private readonly idempotency: IdempotencyService,
    private readonly tenantContext: TenantContextService,
    private readonly turnstile: TurnstileService,
    private readonly warehouseLayout: WarehouseLayoutService,
    private readonly structure: WmsStructureService,
    private readonly warehouseAccess: WarehouseAccessService,
  ) {}

  private warehouseScope(req: AuthedRequest, tenantId: string) {
    return this.warehouseAccess.scopeFor({ tenantId, userId: req.user.sub, role: req.user.membershipRole })
  }

  private async assertWarehouse(req: AuthedRequest, tenantId: string, warehouseId: string) {
    this.warehouseAccess.assert(await this.warehouseScope(req, tenantId), warehouseId)
  }

  /* --------------------------- App config --------------------------- */

  @Public()
  @Get('app/config')
  async appConfig(
    @Query('appVersion') appVersion?: string,
    @Query('tenantId') tenantId?: string,
  ) {
    return this.config.getConfig({ appVersion, tenantId })
  }

  @RequirePermission('home.view')
  @Get('app/config/me')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  async appConfigMe(
    @Req() req: AuthedRequest,
    @Headers('x-app-version') appVersion?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.config.getConfig({ appVersion, tenantId })
  }

  /* ----------------------------- Auth ------------------------------- */

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('auth/login')
  async login(@Body() body: unknown, @Req() req: Request) {
    const parsed = mobileLoginSchema.safeParse(body)
    if (!parsed.success) {
      throw new UnauthorizedException('Payload login invalide')
    }
    const dto = parsed.data
    if (dto.cfTurnstileToken) {
      const ok = await this.turnstile.verifyTurnstileToken(
        dto.cfTurnstileToken,
        getClientIp(req),
      )
      if (!ok) throw new UnauthorizedException('Vérification bot échouée.')
    }
    return this.authMobile.login({
      email: dto.email,
      password: dto.password,
      deviceId: dto.deviceId,
      model: dto.model,
      appVersion: dto.appVersion,
      pin: dto.pin,
      meta: { userAgent: req.headers['user-agent'], ip: getClientIp(req) },
    })
  }

  @Public()
  @Post('auth/refresh')
  async refresh(@Body() body: unknown) {
    const parsed = mobileRefreshSchema.safeParse(body)
    if (!parsed.success) throw new UnauthorizedException('Refresh invalide')
    return this.authMobile.refresh(parsed.data)
  }

  @RequirePermission('home.view')
  @Post('auth/pin')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  async setPin(@Req() req: AuthedRequest, @Body() body: unknown) {
    const parsed = setMobilePinSchema.safeParse(body)
    if (!parsed.success) throw new UnauthorizedException('PIN invalide')
    return this.authMobile.setPin(req.user.sub, parsed.data.pin)
  }

  @RequirePermission('home.view')
  @Delete('auth/pin')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  async clearPin(@Req() req: AuthedRequest) {
    return this.authMobile.clearPin(req.user.sub)
  }

  @RequirePermission('home.view')
  @Get('auth/devices')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  listDevices(@Req() req: AuthedRequest) {
    return this.authMobile.listDevices(req.user.sub)
  }

  @RequirePermission('home.view')
  @Delete('auth/devices/:sessionId')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  revokeOwnDevice(@Req() req: AuthedRequest, @Param('sessionId') sessionId: string) {
    return this.authMobile.revokeDevice(req.user.sub, sessionId)
  }

  @RequirePermission('settings.users')
  @Delete('staff/:userId/devices/:sessionId')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN)
  async revokeStaffDevice(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
    @Param('sessionId') sessionId: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.authMobile.revokeStaffDevice({
      tenantId,
      targetUserId: userId,
      sessionId,
    })
  }

  /* ----------------------------- Scan ------------------------------- */

  @RequirePermission('warehouse.prep.view', 'warehouse.locations.view', 'shipping.scan')
  @Post('scan/resolve')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  async scanResolve(
    @Req() req: AuthedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idemKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = scanResolveBodySchema.safeParse(body)
    if (!parsed.success) {
      return { entityType: 'not_found', allowedActions: [], message: 'Payload invalide' }
    }
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scope = await this.warehouseScope(req, tenantId)
    return this.withIdempotency({
      req,
      res,
      tenantId,
      idemKey,
      path: '/v1/scan/resolve',
      run: () =>
        this.scan.resolve({
          tenantId,
          userId: req.user.sub,
          role: req.user.membershipRole,
          raw: parsed.data.raw,
          context: parsed.data.context,
          scope,
        }),
    })
  }

  /* --------------------------- Offline sync ------------------------- */

  @RequirePermission('warehouse.prep.view', 'warehouse.locations.view', 'shipping.scan')
  @Post('sync/mutations')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  async syncMutation(
    @Req() req: AuthedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idemKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = offlineMutationSchema.safeParse(body)
    if (!parsed.success) {
      return { status: 'rejected', reason: 'invalid_payload', message: 'Mutation invalide' }
    }
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const key = idemKey || parsed.data.idempotencyKey
    const scope = await this.warehouseScope(req, tenantId)
    return this.withIdempotency({
      req,
      res,
      tenantId,
      idemKey: key,
      path: '/v1/sync/mutations',
      run: () =>
        this.sync.applyMutation({
          tenantId,
          userId: req.user.sub,
          mutation: parsed.data,
          scope,
        }),
    })
  }

  @RequirePermission('warehouse.prep.view', 'warehouse.locations.view', 'shipping.scan')
  @Get('sync/tasks')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  async syncTasks(
    @Req() req: AuthedRequest,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.sync.tasksDelta({
      tenantId,
      scope: await this.warehouseScope(req, tenantId),
      userId: req.user.sub,
      cursor,
      limit: limit ? Number(limit) : undefined,
    })
  }

  /* --------------------- WMS live layout (staff) --------------------- */

  @Get('wms/warehouses/:warehouseId/layout/live')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  async layoutLive(@Req() req: AuthedRequest, @Param('warehouseId') warehouseId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.warehouseLayout.getLiveMap(tenantId, warehouseId)
  }

  @Get('wms/warehouses/:warehouseId/layout/occupancy')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  async layoutOccupancy(@Req() req: AuthedRequest, @Param('warehouseId') warehouseId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.warehouseLayout.getOccupancyMap(tenantId, warehouseId)
  }

  @Get('wms/warehouses/:warehouseId/layout/search')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  async layoutSearch(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Query('q') q?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.warehouseLayout.searchOccupancy(tenantId, warehouseId, q ?? '')
  }

  @Get('wms/warehouses/:warehouseId/layout/bins/:locationId')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  async layoutBin(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Param('locationId') locationId: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.warehouseLayout.getBinDetail(tenantId, warehouseId, locationId)
  }

  /* ------------- WMS structure (staff) — replaces the layout map ------------- */

  @Get('wms/warehouses/:warehouseId/structure')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  async structureTree(@Req() req: AuthedRequest, @Param('warehouseId') warehouseId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.structure.getStructure(tenantId, warehouseId)
  }

  @Get('wms/warehouses/:warehouseId/locations')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  async structureLocations(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Query('areaId') areaId?: string,
    @Query('aisle') aisle?: string,
    @Query('fill') fill?: string,
    @Query('q') q?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.structure.listLocations(tenantId, warehouseId, { areaId, aisle, fill, q })
  }

  @Get('wms/warehouses/:warehouseId/locations/:locationId')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  async structureLocation(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Param('locationId') locationId: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.structure.getLocationDetail(tenantId, warehouseId, locationId)
  }

  @Get('wms/warehouses/:warehouseId/putaway-suggestion')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  async putawaySuggestion(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Query('variantId') variantId: string,
    @Query('qty') qty?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.structure.suggestPutaway(tenantId, warehouseId, variantId, Number(qty ?? 1))
  }

  /* ------------------------------ Push ------------------------------ */

  @RequirePermission('home.view')
  @Post('push/register')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  async pushRegister(@Req() req: AuthedRequest, @Body() body: unknown) {
    const parsed = pushRegisterSchema.safeParse(body)
    if (!parsed.success) throw new UnauthorizedException('Token push invalide')
    return this.push.register({
      userId: req.user.sub,
      sessionId: req.user.sid,
      token: parsed.data.token,
      platform: parsed.data.platform,
    })
  }

  @RequirePermission('home.view')
  @Delete('push/register')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  async pushUnregister(@Req() req: AuthedRequest, @Body() body: { token?: string }) {
    if (!body?.token) throw new UnauthorizedException('token requis')
    return this.push.unregister(req.user.sub, body.token)
  }

  /* --------------------- Confirmation call meta --------------------- */

  @Post('confirmation/call-meta')
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @TenantRoles(...STAFF)
  @RequirePermission('confirmation.view')
  async callMeta(
    @Req() req: AuthedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idemKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = callMetaSchema.safeParse(body)
    if (!parsed.success) throw new UnauthorizedException('call-meta invalide')
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.withIdempotency({
      req,
      res,
      tenantId,
      idemKey,
      path: '/v1/confirmation/call-meta',
      run: () =>
        this.callMetaSvc.attach({
          tenantId,
          userId: req.user.sub,
          meta: parsed.data,
        }),
    })
  }

  private async withIdempotency<T>(args: {
    req: AuthedRequest
    res: Response
    tenantId: string
    idemKey?: string
    path: string
    run: () => Promise<T>
  }): Promise<T> {
    const key = args.idemKey?.trim()
    if (!key) return args.run()

    const cached = await this.idempotency.getCached({
      tenantId: args.tenantId,
      userId: args.req.user.sub,
      key,
    })
    if (cached) {
      args.res.status(cached.statusCode)
      return cached.responseJson as T
    }
    const result = await args.run()
    await this.idempotency.save({
      tenantId: args.tenantId,
      userId: args.req.user.sub,
      key,
      method: args.req.method,
      path: args.path,
      statusCode: 200,
      responseJson: result as object,
    })
    return result
  }
}
