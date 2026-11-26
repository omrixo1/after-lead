import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { WarehouseAccessService } from './warehouse-access.service'
import { LabelVerificationService } from './label-verification.service'
import { WmsEtiquetageService } from './wms-etiquetage.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const WMS_OPS = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
  MembershipRole.PREPARATEUR,
] as const

/** Team 2 — Étiquetage (PARCEL_ONLY only). */
@Controller('inventory/wms/etiquetage')
export class WmsEtiquetageController {
  constructor(
    private readonly etiquetage: WmsEtiquetageService,
    private readonly verification: LabelVerificationService,
    private readonly warehouseAccess: WarehouseAccessService,
    private readonly tenantContext: TenantContextService,
    private readonly stores: StoreAccessService,
  ) {}

  private async ctx(req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const who = { tenantId, userId: req.user.sub, role: req.user.membershipRole }
    return { tenantId, userId: req.user.sub, who }
  }

  private async scopeIds(req: AuthedRequest, warehouseId?: string) {
    const { tenantId, who } = await this.ctx(req)
    const access = await this.warehouseAccess.scopeFor(who)
    const filter = this.warehouseAccess.listFilter(access, warehouseId?.trim() || null)
    return {
      tenantId,
      who,
      warehouseIds: filter === undefined ? null : typeof filter === 'string' ? [filter] : filter.in,
    }
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('wms.pack', 'inventory.adjust', 'inventory.view')
  @TenantRoles(...WMS_OPS)
  @Get('queue')
  async queue(
    @Req() req: AuthedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('carrierAccountId') carrierAccountId?: string,
    @Query('boutiqueId') boutiqueId?: string,
  ) {
    const { tenantId, warehouseIds } = await this.scopeIds(req, warehouseId)
    const boutiqueIds = this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId), boutiqueId)
    return this.etiquetage.queue(tenantId, warehouseIds, { carrierAccountId, boutiqueIds })
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('wms.pack', 'inventory.adjust')
  @TenantRoles(...WMS_OPS)
  @Post('batch-print')
  async batchPrint(@Req() req: AuthedRequest, @Body() body: { orderIds?: string[] }) {
    const { tenantId } = await this.ctx(req)
    await this.stores.assertOrders(await this.stores.scopeForRequest(req.user, tenantId), tenantId, body?.orderIds ?? [])
    return this.etiquetage.batchPrintOrderIds(tenantId, body?.orderIds ?? [])
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('wms.pack', 'inventory.adjust')
  @TenantRoles(...WMS_OPS)
  @Post('scan')
  async scan(
    @Req() req: AuthedRequest,
    @Body() body: { labelBarcode?: string; warehouseId?: string },
  ) {
    const { tenantId, userId, who } = await this.ctx(req)
    if (body?.warehouseId) await this.warehouseAccess.assertFor(who, body.warehouseId)
    return this.etiquetage.scan(tenantId, {
      labelBarcode: body?.labelBarcode ?? '',
      warehouseId: body?.warehouseId ?? null,
      actorUserId: userId,
    })
  }

  // ——— Vérification des étiquettes (lots d'impression + scan) ———

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('wms.pack', 'inventory.adjust', 'manifests.view')
  @TenantRoles(...WMS_OPS)
  @Get('verify/batches')
  async verifyBatches(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.verification.batches(tenantId)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('wms.pack', 'inventory.adjust', 'manifests.view')
  @TenantRoles(...WMS_OPS)
  @Get('verify/progress')
  async verifyProgress(@Req() req: AuthedRequest, @Query('batchId') batchId?: string) {
    const { tenantId } = await this.ctx(req)
    return this.verification.progress(tenantId, batchId?.trim() || null)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('wms.pack', 'inventory.adjust', 'manifests.view')
  @TenantRoles(...WMS_OPS)
  @Get('verify/missing')
  async verifyMissing(@Req() req: AuthedRequest, @Query('batchId') batchId?: string) {
    const { tenantId } = await this.ctx(req)
    return this.verification.missing(tenantId, batchId?.trim() || null)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('wms.pack', 'inventory.adjust')
  @TenantRoles(...WMS_OPS)
  @Post('verify/scan')
  async verifyScan(@Req() req: AuthedRequest, @Body() body: { barcode?: string; batchId?: string | null; boutiqueId?: string | null }) {
    const { tenantId, userId } = await this.ctx(req)
    const storeIds = this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId), body?.boutiqueId)
    return this.verification.scan(tenantId, {
      barcode: body?.barcode ?? '',
      batchId: body?.batchId?.trim() || null,
      userId,
      storeIds,
    })
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('wms.pack', 'inventory.adjust')
  @TenantRoles(...WMS_OPS)
  @Post('verify/leave')
  async verifyLeave(@Req() req: AuthedRequest, @Body() body: { orderIds?: string[] }) {
    const { tenantId, userId } = await this.ctx(req)
    await this.stores.assertOrders(await this.stores.scopeForRequest(req.user, tenantId), tenantId, body?.orderIds ?? [])
    return this.verification.leave(tenantId, userId, body?.orderIds ?? [])
  }
}
