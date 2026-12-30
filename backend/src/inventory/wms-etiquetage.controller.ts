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
  @RequirePermission('warehouse.prep.pack', 'inventory.adjust', 'inventory.view')
  @TenantRoles(...WMS_OPS)
  @Get('queue')
  async queue(
    @Req() req: AuthedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('carrierAccountId') carrierAccountId?: string,
    @Query('boutiqueId') boutiqueId?: string,
  ) {
    const { tenantId, warehouseIds } = await this.scopeIds(req, warehouseId)
    // Soft Boutique chip only — Membership Accès boutiques never narrows étiquetage.
    const boutiqueIds = this.stores.resolveOpsFilter(boutiqueId)
    return this.etiquetage.queue(tenantId, warehouseIds, { carrierAccountId, boutiqueIds })
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.prep.pack', 'inventory.adjust', 'inventory.view')
  @TenantRoles(...WMS_OPS)
  @Get('station')
  async station(@Req() req: AuthedRequest, @Query('warehouseId') warehouseId?: string) {
    const { tenantId, warehouseIds } = await this.scopeIds(req, warehouseId)
    return this.etiquetage.station(tenantId, warehouseIds)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @TenantRoles(...WMS_OPS)
  @Post('batch-print')
  async batchPrint(@Req() req: AuthedRequest, @Body() body: { orderIds?: string[] }) {
    const { tenantId } = await this.ctx(req)
    return this.etiquetage.batchPrintOrderIds(tenantId, body?.orderIds ?? [])
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @TenantRoles(...WMS_OPS)
  @Post('scan')
  async scan(
    @Req() req: AuthedRequest,
    @Body() body: { labelBarcode?: string; parcelBarcode?: string; warehouseId?: string },
  ) {
    const { tenantId, userId, who } = await this.ctx(req)
    if (body?.warehouseId) await this.warehouseAccess.assertFor(who, body.warehouseId)
    return this.etiquetage.scan(tenantId, {
      labelBarcode: body?.labelBarcode ?? '',
      parcelBarcode: body?.parcelBarcode ?? null,
      warehouseId: body?.warehouseId ?? null,
      actorUserId: userId,
    })
  }
}
