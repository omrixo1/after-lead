import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import {
  WmsStructureService,
  type AreaFlags,
  type DeactivateScope,
  type OrganizeInput,
} from './wms-structure.service'
import { RequireWmsLocations } from './wms-locations.guard'

type AuthedRequest = Request & { user: JwtPayloadUser }

const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const
const WMS_OPS = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
  MembershipRole.PREPARATEUR,
] as const

type RacksBody = {
  areaId?: string | null
  rackType?: string
  aisle: string
  rackCount: number
  levels: number
  binsPerLevel: number
  capacity?: number | null
  areaFlags?: AreaFlags
}

/** Structure WMS (formulaires) : zones, racks, niveaux, casiers + table des emplacements. */
@Controller('inventory')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class WmsStructureController {
  constructor(
    private readonly structure: WmsStructureService,
    private readonly tenantContext: TenantContextService,
  ) {}

  private tenant(req: AuthedRequest) {
    return this.tenantContext.resolveTenantId(req.user)
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/structure/settings')
  @TenantRoles(...WMS_OPS)
  async getSettings(@Req() req: AuthedRequest) {
    return { namingRule: await this.structure.getNamingRule(await this.tenant(req)) }
  }

  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Put('wms/structure/settings')
  @TenantRoles(...MANAGERS)
  async putSettings(@Req() req: AuthedRequest, @Body() body: { namingRule: string }) {
    return this.structure.updateNamingRule(await this.tenant(req), body?.namingRule ?? '', req.user.sub)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/structure')
  @TenantRoles(...WMS_OPS)
  async get(@Req() req: AuthedRequest, @Param('warehouseId') warehouseId: string) {
    return this.structure.getStructure(await this.tenant(req), warehouseId)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Post('wms/warehouses/:warehouseId/structure/zones')
  @TenantRoles(...MANAGERS)
  async createZone(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: { name: string },
  ) {
    return this.structure.createArea(await this.tenant(req), warehouseId, body?.name ?? '', req.user.sub)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Patch('wms/warehouses/:warehouseId/structure/zones/:areaId')
  @TenantRoles(...MANAGERS)
  async renameZone(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Param('areaId') areaId: string,
    @Body() body: { name: string },
  ) {
    return this.structure.renameArea(await this.tenant(req), warehouseId, areaId, body?.name ?? '', req.user.sub)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Post('wms/warehouses/:warehouseId/structure/racks/preview')
  @TenantRoles(...MANAGERS)
  async previewRacks(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: RacksBody,
  ) {
    return this.structure.previewRacks(await this.tenant(req), warehouseId, body)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Post('wms/warehouses/:warehouseId/structure/racks')
  @TenantRoles(...MANAGERS)
  async createRacks(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: RacksBody,
  ) {
    return this.structure.createRacks(await this.tenant(req), warehouseId, body, req.user.sub)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Post('wms/warehouses/:warehouseId/structure/levels')
  @TenantRoles(...MANAGERS)
  async addLevel(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: { aisle: string; rackNo: number; bins?: number; capacity?: number | null },
  ) {
    return this.structure.addLevel(await this.tenant(req), warehouseId, body, req.user.sub)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Post('wms/warehouses/:warehouseId/structure/bins')
  @TenantRoles(...MANAGERS)
  async addBins(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: { aisle: string; rackNo: number; levelNo: number; count: number; capacity?: number | null },
  ) {
    return this.structure.addBins(await this.tenant(req), warehouseId, body, req.user.sub)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Post('wms/warehouses/:warehouseId/structure/aisles/rename')
  @TenantRoles(...MANAGERS)
  async renameAisle(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: { aisle: string; newAisle: string },
  ) {
    return this.structure.renameAisle(await this.tenant(req), warehouseId, body, req.user.sub)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Patch('wms/warehouses/:warehouseId/locations/:locationId')
  @TenantRoles(...MANAGERS)
  async renameLocation(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Param('locationId') locationId: string,
    @Body() body: { code: string },
  ) {
    return this.structure.renameLocation(
      await this.tenant(req),
      warehouseId,
      locationId,
      body?.code ?? '',
      req.user.sub,
    )
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Post('wms/warehouses/:warehouseId/structure/deactivate/check')
  @TenantRoles(...MANAGERS)
  async checkDeactivate(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: DeactivateScope,
  ) {
    return this.structure.checkDeactivate(await this.tenant(req), warehouseId, body ?? {})
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Post('wms/warehouses/:warehouseId/structure/deactivate')
  @TenantRoles(...MANAGERS)
  async deactivate(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: DeactivateScope,
  ) {
    return this.structure.deactivate(await this.tenant(req), warehouseId, body ?? {}, req.user.sub)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Post('wms/warehouses/:warehouseId/structure/organize/preview')
  @TenantRoles(...MANAGERS)
  async previewOrganize(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: OrganizeInput,
  ) {
    return this.structure.previewOrganize(await this.tenant(req), warehouseId, body ?? { items: [] })
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Post('wms/warehouses/:warehouseId/structure/organize')
  @TenantRoles(...MANAGERS)
  async organize(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: OrganizeInput,
  ) {
    return this.structure.organize(await this.tenant(req), warehouseId, body ?? { items: [] }, req.user.sub)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout', 'inventory.adjust')
  @Post('wms/warehouses/:warehouseId/structure/unorganized/archive-empty')
  @TenantRoles(...MANAGERS)
  async archiveEmptyUnorganized(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: { dryRun?: boolean },
  ) {
    return this.structure.archiveEmptyUnorganized(
      await this.tenant(req),
      warehouseId,
      { dryRun: body?.dryRun === true },
      req.user.sub,
    )
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/locations')
  @TenantRoles(...WMS_OPS)
  async listLocations(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Query('areaId') areaId?: string,
    @Query('aisle') aisle?: string,
    @Query('fill') fill?: string,
    @Query('q') q?: string,
  ) {
    return this.structure.listLocations(await this.tenant(req), warehouseId, { areaId, aisle, fill, q })
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/locations/:locationId')
  @TenantRoles(...WMS_OPS)
  async locationDetail(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Param('locationId') locationId: string,
  ) {
    return this.structure.getLocationDetail(await this.tenant(req), warehouseId, locationId)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/putaway-suggestion')
  @TenantRoles(...WMS_OPS)
  async putawaySuggestion(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Query('variantId') variantId: string,
    @Query('qty') qty?: string,
  ) {
    return this.structure.suggestPutaway(await this.tenant(req), warehouseId, variantId, Number(qty ?? 1))
  }
}
