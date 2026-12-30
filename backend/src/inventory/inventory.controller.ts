import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { MembershipRole, ProductStatus, WarehouseSelectionMode } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { localizeApiResponse, requestLocale, apiMessage } from '../common/api-text'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { PAGE_VIEW_READ_KEYS, RequirePermission } from '../common/decorators/require-permission.decorator'
import { assertWmsVisualDesignerOn } from '../common/feature-flags'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { storedReason } from '../common/stored-reason'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { AppRegistry } from '../apps/core/app-registry'
import { ConnectionsService } from '../apps/core/connections.service'
import { normalizeExternalId, warehouseLocationMatches } from '../apps/core/external-id'
import { CatalogCompareService } from './catalog-compare.service'
import { CatalogSyncOverviewService } from './catalog-sync-overview.service'
import { CategoriesService } from './categories.service'
import { ChannelInventoryService } from './channel-inventory.service'
import { InventorySettingsService } from './inventory-settings.service'
import { ReservationModeService } from './reservation-mode.service'
import { WmsDisableService } from './wms-disable.service'
import { OrderLineBackfillService } from '../orders/order-line-backfill.service'
import { ProductCatalogWriteService, type ImportProductRow } from './product-catalog-write.service'
import { ProductsService } from './products.service'
import type { ConfirmChannelRow } from './channel-units.service'
import { QuantityOfferCandidatesService, type ConfirmCandidateRow } from './quantity-offer-candidates.service'
import { QuantityOffersService, type ApplyOffersInput } from './quantity-offers.service'
import {
  SkuConflictsService,
  type ResolveDifferentInput,
  type ResolveSameInput,
} from './sku-conflicts.service'
import { QcStockService } from './qc-stock.service'
import { StockRuleService } from './stock-rule.service'
import { ShopifyCatalogSyncService } from './shopify-catalog-sync.service'
import { StockService } from './stock.service'
import { StockCountService, type StockCountInput } from './stock-count.service'
import { StockPushService } from './stock-push.service'
import { StockSyncService } from './stock-sync.service'
import { StockSourceMode } from '@prisma/client'
import { WarehouseService } from './warehouse.service'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { WarehouseAccessService } from './warehouse-access.service'
import { WarehouseStaffService } from './warehouse-staff.service'
import { WmsLabelService } from './wms-label.service'
import { WmsPackService } from './wms-pack.service'
import { WmsPickService } from './wms-pick.service'
import { WmsWavePlanningService } from './wms-wave-planning.service'
import { PacksService } from './packs.service'
import { KitCandidatesService } from './kit-candidates.service'
import { KitSnapshotService } from './kit-snapshot.service'
import { WmsPutawayService } from './wms-putaway.service'
import { PickWaveKind, PickWavePriorityMode, PickWaveStatus } from '@prisma/client'
import { WmsService } from './wms.service'
import { WarehouseLayoutService } from './warehouse-layout.service'
import type { LayoutSnapshot } from './warehouse-layout.types'
import { StockEventsService } from './stock-events.service'
import { RequireWmsLocations } from './wms-locations.guard'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const
const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const
const MANAGE = MANAGERS
/** Ops entrepôt : managers + préparateurs (+ agents lecture). */
const WMS_OPS = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
  MembershipRole.PREPARATEUR,
] as const
const WMS_FLOOR = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.PREPARATEUR,
] as const

@Controller('inventory')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class InventoryController {
  constructor(
    private readonly products: ProductsService,
    private readonly quantityOffers: QuantityOffersService,
    private readonly offerCandidates: QuantityOfferCandidatesService,
    private readonly skuConflicts: SkuConflictsService,
    private readonly stock: StockService,
    private readonly warehouses: WarehouseService,
    private readonly shopifyCatalog: ShopifyCatalogSyncService,
    private readonly catalogCompare: CatalogCompareService,
    private readonly inventorySettings: InventorySettingsService,
    private readonly reservationMode: ReservationModeService,
    private readonly wmsDisable: WmsDisableService,
    private readonly qcStock: QcStockService,
    private readonly channelInventory: ChannelInventoryService,
    private readonly connections: ConnectionsService,
    private readonly registry: AppRegistry,
    private readonly tenantContext: TenantContextService,
    private readonly orderLineBackfill: OrderLineBackfillService,
    private readonly stockRules: StockRuleService,
    private readonly categories: CategoriesService,
    private readonly catalogWrite: ProductCatalogWriteService,
    private readonly stockSync: StockSyncService,
    private readonly catalogOverview: CatalogSyncOverviewService,
    private readonly stockPush: StockPushService,
    private readonly wms: WmsService,
    private readonly wmsLabels: WmsLabelService,
    private readonly wmsPutaway: WmsPutawayService,
    private readonly wmsPick: WmsPickService,
    private readonly wmsWavePlanning: WmsWavePlanningService,
    private readonly packs: PacksService,
    private readonly kitCandidates: KitCandidatesService,
    private readonly kitSnapshot: KitSnapshotService,
    private readonly wmsPack: WmsPackService,
    private readonly warehouseStaff: WarehouseStaffService,
    private readonly warehouseAccess: WarehouseAccessService,
    private readonly warehouseLayout: WarehouseLayoutService,
    private readonly stockEvents: StockEventsService,
    private readonly stores: StoreAccessService,
    private readonly stockCount: StockCountService,
  ) {}

  /** Products and stock are shared per workspace; a store filter must still be an allowed store. */
  private async assertStoreFilter(req: AuthedRequest, tenantId: string, boutiqueId?: string) {
    if (boutiqueId) this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId), boutiqueId)
  }

  private warehouseScope(req: AuthedRequest, tenantId: string) {
    return this.warehouseAccess.scopeFor({ tenantId, userId: req.user.sub, role: req.user.membershipRole })
  }

  /** 403 when the warehouse is outside the caller's assigned warehouses (no-op when unknown). */
  private async assertWarehouse(req: AuthedRequest, tenantId: string, warehouseId: string | null | undefined) {
    await this.warehouseAccess.assertFor(
      { tenantId, userId: req.user.sub, role: req.user.membershipRole },
      warehouseId,
    )
  }

  // ——— WMS Phase 1–2 ———
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view', 'shipping.print')
  @Get('wms/warehouses/:warehouseId/tree')
  @TenantRoles(...WMS_OPS)
  async wmsTree(@Req() req: AuthedRequest, @Param('warehouseId') warehouseId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.wms.getTree(tenantId, warehouseId)
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/locations/:locationId/stock')
  @TenantRoles(...WMS_OPS)
  async wmsLocationStock(@Req() req: AuthedRequest, @Param('locationId') locationId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.wms.listLocationStock(tenantId, locationId)
  }

  // ——— Warehouse layout (visual designer) ———
  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/layout')
  @TenantRoles(...WMS_OPS)
  async wmsLayoutGet(@Req() req: AuthedRequest, @Param('warehouseId') warehouseId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouseLayout.getLayoutBundle(tenantId, warehouseId)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout')
  @Put('wms/warehouses/:warehouseId/layout/draft')
  @TenantRoles(...MANAGERS)
  async wmsLayoutSaveDraft(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body()
    body: {
      snapshot: LayoutSnapshot
      namingRule?: string
      widthM?: number
      heightM?: number
      expectedUpdatedAt?: string
    },
  ) {
    assertWmsVisualDesignerOn()
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.snapshot || !Array.isArray(body.snapshot.elements)) {
      throw new BadRequestException(apiMessage('common.required', { field: 'snapshot.elements' }))
    }
    return this.warehouseLayout.saveDraft(tenantId, warehouseId, {
      snapshot: body.snapshot,
      namingRule: body.namingRule,
      widthM: body.widthM,
      heightM: body.heightM,
      expectedUpdatedAt: body.expectedUpdatedAt,
      actorUserId: req.user.sub,
    })
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout')
  @Post('wms/warehouses/:warehouseId/layout/diff')
  @TenantRoles(...MANAGERS)
  async wmsLayoutDiff(@Req() req: AuthedRequest, @Param('warehouseId') warehouseId: string) {
    assertWmsVisualDesignerOn()
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouseLayout.previewPublishDiff(tenantId, warehouseId)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout')
  @Post('wms/warehouses/:warehouseId/layout/publish')
  @TenantRoles(...MANAGERS)
  async wmsLayoutPublish(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body() body: { note?: string; dryRun?: boolean },
  ) {
    assertWmsVisualDesignerOn()
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouseLayout.publish(tenantId, warehouseId, {
      actorUserId: req.user.sub,
      note: body?.note,
      dryRun: body?.dryRun === true,
    })
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout')
  @Post('wms/warehouses/:warehouseId/layout/rollback/:versionId')
  @TenantRoles(...MANAGERS)
  async wmsLayoutRollback(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Param('versionId') versionId: string,
  ) {
    assertWmsVisualDesignerOn()
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouseLayout.rollback(tenantId, warehouseId, versionId, req.user.sub)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout')
  @Post('wms/warehouses/:warehouseId/layout/preview')
  @TenantRoles(...MANAGERS)
  async wmsLayoutPreview(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body()
    body: { snapshot: LayoutSnapshot; namingRule?: string },
  ) {
    assertWmsVisualDesignerOn()
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.warehouseLayout.ensureLayout(tenantId, warehouseId, req.user.sub)
    const layout = await this.prismaLayoutNaming(tenantId, warehouseId, body.namingRule)
    return this.warehouseLayout.previewGeneration(body.snapshot, layout)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout')
  @Post('wms/warehouses/:warehouseId/layout/validate')
  @TenantRoles(...MANAGERS)
  async wmsLayoutValidate(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Body()
    body: { snapshot: LayoutSnapshot; namingRule?: string },
  ) {
    assertWmsVisualDesignerOn()
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.warehouseLayout.ensureLayout(tenantId, warehouseId, req.user.sub)
    const rule = await this.prismaLayoutNaming(tenantId, warehouseId, body.namingRule)
    return this.warehouseLayout.validateDraft(body.snapshot, rule)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.layout')
  @Post('wms/warehouses/:warehouseId/layout/check-removal')
  @TenantRoles(...MANAGERS)
  async wmsLayoutCheckRemoval(
    @Req() req: AuthedRequest,
    @Param('warehouseId') _warehouseId: string,
    @Body() body: { locationIds: string[] },
  ) {
    assertWmsVisualDesignerOn()
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.locationIds) ? body.locationIds.filter(Boolean) : []
    return this.warehouseLayout.assertLocationsRemovable(tenantId, ids)
  }

  // ——— WMS layout live map (Phase 4) ———
  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.locations.layout', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/layout/live')
  @TenantRoles(...WMS_OPS)
  async wmsLayoutLive(@Req() req: AuthedRequest, @Param('warehouseId') warehouseId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouseLayout.getLiveMap(tenantId, warehouseId)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.locations.layout', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/layout/occupancy')
  @TenantRoles(...WMS_OPS)
  async wmsLayoutOccupancy(@Req() req: AuthedRequest, @Param('warehouseId') warehouseId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouseLayout.getOccupancyMap(tenantId, warehouseId)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.locations.layout', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/layout/search')
  @TenantRoles(...WMS_OPS)
  async wmsLayoutSearch(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Query('q') q?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouseLayout.searchOccupancy(tenantId, warehouseId, q ?? '')
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.locations.layout', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/layout/bins/:locationId')
  @TenantRoles(...WMS_OPS)
  async wmsLayoutBinDetail(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Param('locationId') locationId: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouseLayout.getBinDetail(tenantId, warehouseId, locationId)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.locations.layout', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/layout/picks')
  @TenantRoles(...WMS_OPS)
  async wmsLayoutPicks(@Req() req: AuthedRequest, @Param('warehouseId') warehouseId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouseLayout.getOpenPickOverlay(tenantId, warehouseId)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.locations.layout', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/layout/putaway-suggestions')
  @TenantRoles(...WMS_OPS)
  async wmsLayoutPutawaySuggestions(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouseLayout.getPutawaySuggestions(tenantId, warehouseId)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.locations.layout', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/layout/waves/:waveId/path')
  @TenantRoles(...WMS_OPS)
  async wmsLayoutWavePath(
    @Req() req: AuthedRequest,
    @Param('warehouseId') warehouseId: string,
    @Param('waveId') waveId: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouseLayout.getWavePickPath(tenantId, warehouseId, waveId)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.locations.layout', 'inventory.view')
  @Get('wms/warehouses/:warehouseId/layout/stream')
  @TenantRoles(...WMS_OPS)
  async wmsLayoutStream(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Param('warehouseId') warehouseId: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    res.status(200)
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('X-Accel-Buffering', 'no')
    if (typeof (res as Response & { flushHeaders?: () => void }).flushHeaders === 'function') {
      ;(res as Response & { flushHeaders: () => void }).flushHeaders()
    }
    res.write(
      `event: connected\ndata: ${JSON.stringify({ tenantId, warehouseId, at: new Date().toISOString() })}\n\n`,
    )
    const unsub = this.stockEvents.subscribe(tenantId, warehouseId, (payload) => {
      this.warehouseLayout.invalidateOccupancyCache(warehouseId)
      res.write(`event: ${payload.type}\ndata: ${JSON.stringify(payload)}\n\n`)
    })
    const ping = setInterval(() => {
      res.write(`event: ping\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`)
    }, 25_000)
    req.on('close', () => {
      clearInterval(ping)
      unsub()
    })
  }

  /** Resolve naming rule: body override → saved layout → default. */
  private async prismaLayoutNaming(
    tenantId: string,
    warehouseId: string,
    override?: string,
  ): Promise<string> {
    if (override?.trim()) return override.trim()
    const layout = await this.warehouseLayout.ensureLayout(tenantId, warehouseId)
    return layout.namingRule
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.adjust')
  @Post('wms/locations/bulk')
  @TenantRoles(...MANAGERS)
  async wmsBulkLocations(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      warehouseId: string
      zoneType?: 'RECEIVING' | 'STORAGE' | 'STAGING' | 'SHIPPING' | 'RETURNS_QC' | 'SCRAP'
      aisle: string
      rackFrom: number
      rackTo: number
      levelFrom: number
      levelTo: number
      bin?: string | null
      pickable?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.wms.bulkCreateLocations(tenantId, body)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.movements.move', 'inventory.adjust')
  @Post('wms/move')
  @TenantRoles(...WMS_FLOOR)
  async wmsMove(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      fromLocationId: string
      toLocationId: string
      variantId: string
      qty: number
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.locationWarehouse(tenantId, body.fromLocationId))
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.locationWarehouse(tenantId, body.toLocationId))
    return this.wms.moveStock({
      tenantId,
      ...body,
      actorUserId: req.user.sub,
    })
  }

  // ——— WMS Phase 2 : Rangement ———
  @RequireWmsLocations()
  @RequirePermission('warehouse.putaway.view', 'warehouse.reception.view', 'inventory.adjust')
  @Post('wms/putaway')
  @TenantRoles(...WMS_FLOOR)
  async wmsCreatePutaway(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      warehouseId: string
      sourceType?: string
      sourceRef?: string
      lines?: Array<{ variantId: string; qty: number; fromLocationId?: string }>
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, body.warehouseId)
    return this.wmsPutaway.createTask(tenantId, {
      ...body,
      assignedUserId: req.user.sub,
    })
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/putaway')
  @TenantRoles(...WMS_OPS)
  async wmsListPutaway(@Req() req: AuthedRequest, @Query('warehouseId') warehouseId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scope = await this.warehouseScope(req, tenantId)
    return this.wmsPutaway.listOpen(tenantId, this.warehouseAccess.listFilter(scope, warehouseId))
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/putaway/:taskId')
  @TenantRoles(...WMS_OPS)
  async wmsGetPutaway(@Req() req: AuthedRequest, @Param('taskId') taskId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.putawayTaskWarehouse(tenantId, taskId))
    return this.wmsPutaway.getTask(tenantId, taskId)
  }

  @RequireWmsLocations()
  @RequirePermission('warehouse.putaway.view', 'warehouse.reception.view', 'inventory.adjust')
  @Post('wms/putaway/:taskId/lines/:lineId/confirm')
  @TenantRoles(...WMS_FLOOR)
  async wmsConfirmPutaway(
    @Req() req: AuthedRequest,
    @Param('taskId') taskId: string,
    @Param('lineId') lineId: string,
    @Body() body: { qty: number; toLocationId?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.putawayTaskWarehouse(tenantId, taskId))
    return this.wmsPutaway.confirmLine(tenantId, {
      taskId,
      lineId,
      qty: body.qty,
      toLocationId: body.toLocationId,
      actorUserId: req.user.sub,
    })
  }

  // ——— WMS Phase 2 : Préparation (picking) ———
  @RequirePermission('warehouse.prep.pick', 'inventory.adjust')
  @Post('wms/pick/tasks')
  @TenantRoles(...WMS_FLOOR)
  async wmsCreatePickTasks(
    @Req() req: AuthedRequest,
    @Body() body: { warehouseId: string; orderIds: string[] },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, body.warehouseId)
    return this.wmsPick.createTasksForOrders(tenantId, {
      warehouseId: body.warehouseId,
      orderIds: body.orderIds ?? [],
      assignedUserId: req.user.sub,
    })
  }

  @RequirePermission('warehouse.prep.pick', 'inventory.adjust')
  @Post('wms/pick/waves')
  @TenantRoles(...WMS_FLOOR)
  async wmsCreateWave(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      warehouseId: string
      kind?: PickWaveKind
      orderIds?: string[]
      carrierAccountId?: string
      boutiqueId?: string
      cutoffAt?: string
      priorityMode?: PickWavePriorityMode
      maxOrders?: number
      maxUnits?: number
      variantIds?: string[]
      suggestionKey?: string
      assignedUserId?: string
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, body.warehouseId)
    if (body.kind) {
      return this.wmsWavePlanning.createPlannedWave(tenantId, {
        warehouseId: body.warehouseId,
        kind: body.kind,
        orderIds: body.orderIds,
        carrierAccountId: body.carrierAccountId,
        boutiqueId: body.boutiqueId,
        cutoffAt: body.cutoffAt,
        priorityMode: body.priorityMode,
        maxOrders: body.maxOrders,
        maxUnits: body.maxUnits,
        variantIds: body.variantIds,
        suggestionKey: body.suggestionKey,
        assignedUserId: body.assignedUserId,
        actorUserId: req.user.sub,
      })
    }
    return this.wmsPick.createWave(tenantId, {
      warehouseId: body.warehouseId,
      orderIds: body.orderIds ?? [],
      carrierAccountId: body.carrierAccountId,
      assignedUserId: req.user.sub,
    })
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pick/board-kpis')
  @TenantRoles(...WMS_OPS)
  async wmsBoardKpis(@Req() req: AuthedRequest, @Query('warehouseId') warehouseId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!warehouseId?.trim()) {
      throw new BadRequestException(apiMessage('common.required', { field: 'warehouseId' }))
    }
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.wmsWavePlanning.boardKpis(tenantId, warehouseId)
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pick/wave-suggestions')
  @TenantRoles(...WMS_OPS)
  async wmsWaveSuggestions(@Req() req: AuthedRequest, @Query('warehouseId') warehouseId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!warehouseId?.trim()) {
      throw new BadRequestException(apiMessage('common.required', { field: 'warehouseId' }))
    }
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.wmsWavePlanning.suggestions(tenantId, warehouseId)
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pick/waves')
  @TenantRoles(...WMS_OPS)
  async wmsListWaves(
    @Req() req: AuthedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('status') status?: PickWaveStatus,
    @Query('cursor') cursor?: string,
    @Query('take') take?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!warehouseId?.trim()) {
      throw new BadRequestException(apiMessage('common.required', { field: 'warehouseId' }))
    }
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.wmsWavePlanning.listWaves(tenantId, {
      warehouseId,
      status,
      cursor,
      take: take ? Number(take) : undefined,
    })
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pick/waves/:waveId')
  @TenantRoles(...WMS_OPS)
  async wmsGetWave(@Req() req: AuthedRequest, @Param('waveId') waveId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsWavePlanning.getWave(tenantId, waveId)
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pick/waves/:waveId/orders')
  @TenantRoles(...WMS_OPS)
  async wmsWaveOrders(
    @Req() req: AuthedRequest,
    @Param('waveId') waveId: string,
    @Query('cursor') cursor?: string,
    @Query('take') take?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsWavePlanning.listWaveOrders(tenantId, waveId, {
      cursor,
      take: take ? Number(take) : undefined,
    })
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pick/waves/:waveId/lines')
  @TenantRoles(...WMS_OPS)
  async wmsWaveLines(@Req() req: AuthedRequest, @Param('waveId') waveId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsWavePlanning.getWaveLines(tenantId, waveId)
  }

  @RequirePermission('warehouse.prep.pick', 'inventory.adjust')
  @Post('wms/pick/waves/:waveId/claim')
  @TenantRoles(...WMS_FLOOR)
  async wmsClaimWave(@Req() req: AuthedRequest, @Param('waveId') waveId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsWavePlanning.claimWave(tenantId, waveId, req.user.sub)
  }

  @RequirePermission('inventory.adjust')
  @Post('wms/pick/waves/:waveId/assign')
  @TenantRoles(...MANAGERS)
  async wmsAssignWave(
    @Req() req: AuthedRequest,
    @Param('waveId') waveId: string,
    @Body() body: { userId?: string | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsWavePlanning.assignWave(tenantId, waveId, body.userId?.trim() || null)
  }

  @RequirePermission('warehouse.prep.pick', 'inventory.adjust')
  @Post('wms/pick/waves/:waveId/lines/:lineId/confirm')
  @TenantRoles(...WMS_FLOOR)
  async wmsConfirmWaveLine(
    @Req() req: AuthedRequest,
    @Param('waveId') waveId: string,
    @Param('lineId') lineId: string,
    @Body() body: { qty: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsWavePlanning.confirmWaveLine(tenantId, {
      waveId,
      lineId,
      qty: body.qty,
      actorUserId: req.user.sub,
    })
  }

  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @Post('wms/pick/waves/:waveId/pack/next-scan')
  @TenantRoles(...WMS_FLOOR)
  async wmsWaveMonoNextScan(
    @Req() req: AuthedRequest,
    @Param('waveId') waveId: string,
    @Body() body: { barcode: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsWavePlanning.monoNextScan(tenantId, {
      waveId,
      barcode: body.barcode ?? '',
      actorUserId: req.user.sub,
    })
  }

  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @Post('wms/pick/waves/:waveId/pack/tote')
  @TenantRoles(...WMS_FLOOR)
  async wmsWaveMultiTote(
    @Req() req: AuthedRequest,
    @Param('waveId') waveId: string,
    @Body() body: { toteNumber: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsWavePlanning.multiToteSession(tenantId, {
      waveId,
      toteNumber: body.toteNumber,
    })
  }

  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @Post('wms/pick/waves/:waveId/pack/mark-packed')
  @TenantRoles(...WMS_FLOOR)
  async wmsWaveMarkPacked(
    @Req() req: AuthedRequest,
    @Param('waveId') waveId: string,
    @Body() body: { orderId: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    await this.wmsWavePlanning.markWaveOrderPacked(tenantId, waveId, body.orderId)
    return { ok: true }
  }

  /** Batch label order IDs (packing sequence) — client prints via /shipping/labels. */
  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @Post('wms/pick/waves/:waveId/labels.pdf')
  @TenantRoles(...WMS_FLOOR)
  async wmsWaveLabelsPdf(@Req() req: AuthedRequest, @Param('waveId') waveId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsWavePlanning.waveLabelOrderIds(tenantId, waveId)
  }

  /** LABEL_ONLY: scan label + prepack parcel → READY_TO_SHIP. */
  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @Post('wms/pick/waves/:waveId/pack/label-only')
  @TenantRoles(...WMS_FLOOR)
  async wmsWaveLabelOnlyPack(
    @Req() req: AuthedRequest,
    @Param('waveId') waveId: string,
    @Body() body: { labelBarcode?: string; parcelBarcode?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsWavePlanning.labelOnlyPack(tenantId, {
      waveId,
      labelBarcode: body.labelBarcode ?? '',
      parcelBarcode: body.parcelBarcode ?? '',
      actorUserId: req.user.sub,
    })
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pick/board')
  @TenantRoles(...WMS_OPS)
  async wmsPickBoard(@Req() req: AuthedRequest, @Query('warehouseId') warehouseId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!warehouseId?.trim()) {
      throw new BadRequestException(apiMessage('common.required', { field: 'warehouseId' }))
    }
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.wmsPick.board(tenantId, warehouseId)
  }

  /** Take an open task for yourself (a task already being picked by someone else is refused). */
  @RequirePermission('warehouse.prep.pick', 'inventory.adjust')
  @Post('wms/pick/tasks/:taskId/claim')
  @TenantRoles(...WMS_FLOOR)
  async wmsClaimPickTask(@Req() req: AuthedRequest, @Param('taskId') taskId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.pickTaskWarehouse(tenantId, taskId))
    return this.wmsPick.assignTask(tenantId, taskId, req.user.sub, { claim: true })
  }

  @RequirePermission('inventory.adjust')
  @Post('wms/pick/tasks/:taskId/assign')
  @TenantRoles(...MANAGERS)
  async wmsAssignPickTask(
    @Req() req: AuthedRequest,
    @Param('taskId') taskId: string,
    @Body() body: { userId?: string | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.pickTaskWarehouse(tenantId, taskId))
    return this.wmsPick.assignTask(tenantId, taskId, body.userId?.trim() || null)
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pick/tasks')
  @TenantRoles(...WMS_OPS)
  async wmsListPickTasks(
    @Req() req: AuthedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('mine') mine?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scope = await this.warehouseScope(req, tenantId)
    return this.wmsPick.listOpenTasks(tenantId, {
      warehouseId: this.warehouseAccess.listFilter(scope, warehouseId),
      assignedUserId: mine === '1' ? req.user.sub : undefined,
    })
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pick/tasks/:taskId')
  @TenantRoles(...WMS_OPS)
  async wmsGetPickTask(@Req() req: AuthedRequest, @Param('taskId') taskId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.pickTaskWarehouse(tenantId, taskId))
    return this.wmsPick.getTaskForPick(tenantId, taskId)
  }

  @RequirePermission('warehouse.prep.pick', 'inventory.adjust')
  @Post('wms/pick/tasks/:taskId/lines/:lineId/confirm')
  @TenantRoles(...WMS_FLOOR)
  async wmsConfirmPick(
    @Req() req: AuthedRequest,
    @Param('taskId') taskId: string,
    @Param('lineId') lineId: string,
    @Body() body: { qty: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.pickTaskWarehouse(tenantId, taskId))
    return this.wmsPick.confirmLine(tenantId, {
      taskId,
      lineId,
      qty: body.qty,
      actorUserId: req.user.sub,
    })
  }

  @RequirePermission('warehouse.prep.pick', 'inventory.adjust')
  @Post('wms/pick/tasks/:taskId/lines/:lineId/short')
  @TenantRoles(...WMS_FLOOR)
  async wmsShortPick(
    @Req() req: AuthedRequest,
    @Param('taskId') taskId: string,
    @Param('lineId') lineId: string,
    @Body()
    body: {
      reason?: string
      resolution?: 'MARK_ONLY' | 'AWAIT_STOCK' | 'PARTIAL_SHIP'
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.pickTaskWarehouse(tenantId, taskId))
    return this.wmsPick.shortLine(tenantId, {
      taskId,
      lineId,
      reason: body.reason,
      resolution: body.resolution,
      actorUserId: req.user.sub,
    })
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pick/waves/:waveId/consolidated')
  @TenantRoles(...WMS_OPS)
  async wmsWaveConsolidated(@Req() req: AuthedRequest, @Param('waveId') waveId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsPick.getWaveConsolidated(tenantId, waveId)
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pick/waves/:waveId/sort')
  @TenantRoles(...WMS_OPS)
  async wmsWaveSort(
    @Req() req: AuthedRequest,
    @Param('waveId') waveId: string,
    @Query('barcode') barcode?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!barcode?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'barcode' }))
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.waveWarehouse(tenantId, waveId))
    return this.wmsPick.sortToOrderHint(tenantId, waveId, barcode)
  }

  // ——— WMS Phase 3 : Colisage ———
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pack/queue')
  @TenantRoles(...WMS_OPS)
  async wmsPackQueue(@Req() req: AuthedRequest, @Query('warehouseId') warehouseId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scope = await this.warehouseScope(req, tenantId)
    return this.wmsPack.listQueue(tenantId, {
      warehouseId: this.warehouseAccess.listFilter(scope, warehouseId),
    })
  }

  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @Post('wms/pack/:orderId/start')
  @TenantRoles(...WMS_FLOOR)
  async wmsPackStart(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.orderWarehouse(tenantId, orderId))
    return this.wmsPack.startOrGet(tenantId, orderId, req.user.sub)
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @Get('wms/pack/:orderId')
  @TenantRoles(...WMS_OPS)
  async wmsPackGet(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.orderWarehouse(tenantId, orderId))
    return this.wmsPack.get(tenantId, orderId)
  }

  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @Post('wms/pack/:orderId/scan')
  @TenantRoles(...WMS_FLOOR)
  async wmsPackScan(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body() body: { code?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.orderWarehouse(tenantId, orderId))
    if (!body.code?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'code' }))
    return localizeApiResponse(await this.wmsPack.scan(tenantId, orderId, body.code, req.user.sub), requestLocale(req))
  }

  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @Post('wms/pack/:orderId/complete')
  @TenantRoles(...WMS_FLOOR)
  async wmsPackComplete(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.orderWarehouse(tenantId, orderId))
    return this.wmsPack.complete(tenantId, orderId, req.user.sub)
  }

  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @Post('wms/pack/:orderId/lines/:lineId/missing')
  @TenantRoles(...WMS_FLOOR)
  async wmsPackMissing(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Param('lineId') lineId: string,
    @Body() body: { reason?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.orderWarehouse(tenantId, orderId))
    const reason = body.reason as 'RUPTURE' | 'DAMAGED' | 'NOT_FOUND' | undefined
    if (!reason) throw new BadRequestException(apiMessage('inventory.packReasonRequired'))
    return this.wmsPack.markMissing(tenantId, orderId, { lineId, reason })
  }

  /** +1 sans scan (article sans SKU / code-barres) — responsable entrepôt, tracé dans l’historique. */
  @RequirePermission('warehouse.prep.manual_confirm')
  @Post('wms/pack/:orderId/lines/:lineId/confirm')
  @TenantRoles(...WMS_FLOOR)
  async wmsPackManualConfirm(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Param('lineId') lineId: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.orderWarehouse(tenantId, orderId))
    return this.wmsPack.manualConfirm(tenantId, orderId, lineId, req.user.sub)
  }

  @RequirePermission('warehouse.prep.pack', 'inventory.adjust')
  @Post('wms/pack/:orderId/reset')
  @TenantRoles(...WMS_FLOOR)
  async wmsPackReset(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, await this.warehouseAccess.orderWarehouse(tenantId, orderId))
    return this.wmsPack.reset(tenantId, orderId)
  }

  @RequirePermission('inventory.adjust')
  @Post('wms/variants/:variantId/barcode')
  @TenantRoles(...MANAGERS)
  async wmsBarcode(
    @Req() req: AuthedRequest,
    @Param('variantId') variantId: string,
    @Body() body: { value?: string; kind?: 'EAN' | 'INTERNAL' | 'ALIAS'; ensureInternal?: boolean },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (body.ensureInternal) return this.wms.ensureInternalBarcode(tenantId, variantId)
    if (!body.value) throw new BadRequestException(apiMessage('common.required', { field: 'value' }))
    return this.wms.upsertBarcode(tenantId, variantId, body.value, body.kind ?? 'ALIAS')
  }

  @RequirePermission('inventory.view')
  @Get('wms/variants/:variantId/barcodes')
  @TenantRoles(...WMS_OPS)
  async wmsListBarcodes(@Req() req: AuthedRequest, @Param('variantId') variantId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.wms.listBarcodes(tenantId, variantId)
  }

  @RequirePermission('inventory.view', 'warehouse.locations.view', 'warehouse.prep.view')
  @Get('wms/resolve-barcode')
  @TenantRoles(...ALL)
  async wmsResolveBarcode(
    @Req() req: AuthedRequest,
    @Query('q') q?: string,
    @Query('stockable') stockable?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!q?.trim()) return { variant: null }
    const variant = await this.wms.resolveBarcode(tenantId, q, { stockable: stockable === '1' || stockable === 'true' })
    return { variant }
  }

  @RequirePermission('settings.users')
  @Get('wms/staff/:userId')
  @TenantRoles(...MANAGERS)
  async wmsStaffGet(@Req() req: AuthedRequest, @Param('userId') userId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return { items: await this.warehouseStaff.listForUser(tenantId, userId) }
  }

  @RequirePermission('settings.users')
  @Post('wms/staff/:userId')
  @TenantRoles(...MANAGERS)
  async wmsStaffSet(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
    @Body() body: { warehouseIds?: string[] },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return {
      items: await this.warehouseStaff.setForUser(tenantId, userId, body.warehouseIds ?? []),
    }
  }

  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.ready.view', 'inventory.view', 'products.view', 'shipping.print')
  @Get('wms/my-warehouses')
  @TenantRoles(...WMS_OPS)
  async wmsMyWarehouses(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scope = await this.warehouseScope(req, tenantId)
    return scope.all
      ? { all: true, reason: scope.reason, warehouseIds: [] as string[] }
      : { all: false, reason: 'assigned' as const, warehouseIds: scope.warehouseIds }
  }

  @RequirePermission('settings.users')
  @Get('wms/staff-unassigned')
  @TenantRoles(...MANAGERS)
  async wmsStaffUnassigned(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return { items: await this.warehouseAccess.listUnassignedStaff(tenantId) }
  }

  @RequirePermission('shipping.print', 'warehouse.prep.view', 'inventory.view')
  @Post('wms/labels/locations')
  @TenantRoles(...WMS_OPS)
  async wmsLabelLocations(
    @Req() req: AuthedRequest,
    @Body() body: { locationIds?: string[]; format?: '50x30' | '50x25' | '100x50' | 'A4' },
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = body.locationIds ?? []
    if (!ids.length) throw new BadRequestException(apiMessage('common.required', { field: 'locationIds' }))
    const format = body.format ?? '50x30'
    const pdf = await this.wmsLabels.locationLabelsPdf(tenantId, ids, format)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'inline; filename="etiquettes-emplacements.pdf"')
    return res.send(pdf)
  }

  @RequirePermission('shipping.print', 'warehouse.prep.view', 'inventory.view')
  @Post('wms/labels/products')
  @TenantRoles(...WMS_OPS)
  async wmsLabelProducts(
    @Req() req: AuthedRequest,
    @Body() body: { variantIds?: string[]; format?: '50x30' | '100x150' },
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = body.variantIds ?? []
    if (!ids.length) throw new BadRequestException(apiMessage('common.required', { field: 'variantIds' }))
    const pdf = await this.wmsLabels.productLabelsPdf(tenantId, ids, body.format ?? '50x30')
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'inline; filename="etiquettes-produits.pdf"')
    return res.send(pdf)
  }

  @RequirePermission(...PAGE_VIEW_READ_KEYS)
  @Get('warehouses')
  @TenantRoles(...ALL)
  async listWarehouses(
    @Req() req: AuthedRequest,
    @Query('includeArchived') includeArchived?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouses.listForUi(tenantId, {
      includeArchived: includeArchived === '1' || includeArchived === 'true',
    })
  }

  @RequirePermission('inventory.adjust')
  @Post('warehouses')
  @TenantRoles(...ALL)
  async createWarehouse(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      name: string
      governorate?: string | null
      city?: string | null
      address?: string | null
      phone?: string | null
      priority?: number
      active?: boolean
      isDefault?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouses.create(tenantId, body)
  }

  @RequirePermission('inventory.adjust')
  @Patch('warehouses/:id')
  @TenantRoles(...ALL)
  async updateWarehouse(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: Partial<{
      name: string
      governorate: string | null
      city: string | null
      address: string | null
      phone: string | null
      priority: number
      active: boolean
      isDefault: boolean
      useAsSender: boolean
    }>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouses.update(tenantId, id, body)
  }

  @RequirePermission('inventory.adjust')
  @Post('warehouses/reorder')
  @TenantRoles(...ALL)
  async reorderWarehouses(
    @Req() req: AuthedRequest,
    @Body() body: { orderedIds: string[] },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!Array.isArray(body?.orderedIds)) {
      throw new BadRequestException(apiMessage('common.required', { field: 'orderedIds' }))
    }
    return this.warehouses.reorder(tenantId, body.orderedIds)
  }

  /** Emplacements canal → entrepôts (lecture seule, mode Boutique). */
  @RequirePermission('inventory.view', 'products.view')
  @Get('warehouses/channel-mappings')
  @TenantRoles(...ALL)
  async channelMappings(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const locations = await this.channelInventory.listLocationsForTenant(tenantId)
    return this.warehouses.listChannelMappings(tenantId, locations)
  }

  /** @deprecated alias → channel-mappings */
  @RequirePermission('inventory.view', 'products.view')
  @Get('warehouses/shopify-mappings')
  @TenantRoles(...ALL)
  async shopifyMappingsAlias(@Req() req: AuthedRequest) {
    return this.channelMappings(req)
  }

  /** Crée / met à jour les entrepôts depuis les locations canal actives. */
  @RequirePermission('inventory.adjust')
  @Post('warehouses/sync-channel-locations')
  @TenantRoles(...ALL)
  async syncChannelLocations(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const locations = await this.channelInventory.listLocationsForTenant(tenantId)
    return this.warehouses.syncFromChannelLocations(tenantId, locations)
  }

  /** @deprecated alias → sync-channel-locations */
  @RequirePermission('inventory.adjust')
  @Post('warehouses/sync-shopify-locations')
  @TenantRoles(...ALL)
  async syncShopifyLocationsAlias(@Req() req: AuthedRequest) {
    return this.syncChannelLocations(req)
  }

  @RequirePermission('inventory.adjust')
  @Post('warehouses/:id/archive')
  @TenantRoles(...ALL)
  async archiveWarehouse(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouses.archive(tenantId, id)
  }

  @RequirePermission('inventory.adjust')
  @Post('warehouses/:id/restore')
  @TenantRoles(...ALL)
  async restoreWarehouse(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouses.restore(tenantId, id)
  }

  @RequirePermission('inventory.adjust')
  @Delete('warehouses/:id')
  @TenantRoles(...ALL)
  async deleteWarehouseAlias(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.warehouses.archive(tenantId, id)
  }

  @RequirePermission('products.view')
  @Get('products')
  @TenantRoles(...ALL)
  async listProducts(
    @Req() req: AuthedRequest,
    @Query('q') q?: string,
    @Query('lowStock') lowStock?: string,
    @Query('outOfStock') outOfStock?: string,
    @Query('unmapped') unmapped?: string,
    @Query('missingSku') missingSku?: string,
    @Query('connectionId') connectionId?: string,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertStoreFilter(req, tenantId, boutiqueId)
    return this.products.list({
      tenantId,
      q,
      lowStock: lowStock === '1' || lowStock === 'true',
      outOfStock: outOfStock === '1' || outOfStock === 'true',
      unmapped: unmapped === '1' || unmapped === 'true',
      missingSku: missingSku === '1' || missingSku === 'true',
      connectionId,
      boutiqueId: boutiqueId || undefined,
      categoryId: categoryId || undefined,
      status:
        status === 'ARCHIVED'
          ? ProductStatus.ARCHIVED
          : status === 'DRAFT'
            ? ProductStatus.DRAFT
            : status === 'ALL'
              ? undefined
              : ProductStatus.ACTIVE,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    })
  }

  /** Catalogue index: list + stats, one bag load. Must be registered before `products/:id`. */
  @RequirePermission('products.view')
  @Get('products/page')
  @TenantRoles(...ALL)
  async productsPage(
    @Req() req: AuthedRequest,
    @Query('q') q?: string,
    @Query('lowStock') lowStock?: string,
    @Query('outOfStock') outOfStock?: string,
    @Query('unmapped') unmapped?: string,
    @Query('missingSku') missingSku?: string,
    @Query('connectionId') connectionId?: string,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertStoreFilter(req, tenantId, boutiqueId)
    return this.products.page({
      tenantId,
      q,
      lowStock: lowStock === '1' || lowStock === 'true',
      outOfStock: outOfStock === '1' || outOfStock === 'true',
      unmapped: unmapped === '1' || unmapped === 'true',
      missingSku: missingSku === '1' || missingSku === 'true',
      connectionId,
      boutiqueId: boutiqueId || undefined,
      categoryId: categoryId || undefined,
      status:
        status === 'ARCHIVED'
          ? ProductStatus.ARCHIVED
          : status === 'DRAFT'
            ? ProductStatus.DRAFT
            : status === 'ALL'
              ? undefined
              : ProductStatus.ACTIVE,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    })
  }

  @RequirePermission('products.view')
  @Get('products/stats')
  @TenantRoles(...ALL)
  async productStats(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.stats(tenantId)
  }

  @RequirePermission(...PAGE_VIEW_READ_KEYS)
  @Get('products/unmapped-count')
  @TenantRoles(...ALL)
  async productUnmappedCount(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.unmappedCount(tenantId)
  }

  @RequirePermission('products.view')
  @Get('products/export')
  @TenantRoles(...ALL)
  async exportProducts(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.catalogWrite.exportCsv(tenantId)
  }

  /** Création manuelle d’un produit (Catalogue → Créer un produit). */
  @RequirePermission('products.edit', 'products.kits')
  @Post('products')
  @TenantRoles(...ALL)
  async createProduct(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      title: string
      description?: string | null
      imageUrl?: string | null
      categoryId?: string | null
      variants: Array<{
        title?: string
        sku?: string | null
        barcode?: string | null
        price?: number
        costPrice?: number | null
      }>
      stock?: Array<{ variantIndex: number; warehouseId: string; qty: number }>
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.catalogWrite.createProduct(tenantId, req.user.sub, body)
  }

  /** Import catalogue structuré (mapping fait par l’interface). */
  @RequirePermission('products.edit', 'products.kits')
  @Post('products/import')
  @TenantRoles(...ALL)
  async importProducts(
    @Req() req: AuthedRequest,
    @Body() body: { rows?: ImportProductRow[] },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!Array.isArray(body?.rows)) throw new BadRequestException(apiMessage('common.required', { field: 'rows' }))
    return this.catalogWrite.importProducts(tenantId, req.user.sub, body.rows)
  }

  @RequirePermission('products.view')
  @Get('products/:id')
  @TenantRoles(...ALL)
  async getProduct(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.getOne(tenantId, id)
  }

  @RequirePermission('products.delete')
  @Post('products/:id/archive')
  @TenantRoles(...ALL)
  async archiveProduct(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.archiveProduct(tenantId, id, req.user.membershipRole ?? undefined)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Patch('brand-listings/:id')
  @TenantRoles(...ALL)
  async patchBrandListing(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      title?: string
      price?: number
      compareAtPrice?: number | null
      active?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (
      body?.title == null &&
      body?.price == null &&
      body?.compareAtPrice === undefined &&
      body?.active == null
    ) {
      throw new BadRequestException(apiMessage('inventory.nothingToUpdate'))
    }
    return this.products.patchBrandListing(
      tenantId,
      id,
      {
        ...(body.title != null ? { title: body.title } : {}),
        ...(body.price != null ? { price: Number(body.price) } : {}),
        ...(body.compareAtPrice !== undefined ? { compareAtPrice: body.compareAtPrice } : {}),
        ...(body.active != null ? { active: Boolean(body.active) } : {}),
      },
      req.user.membershipRole ?? undefined,
    )
  }

  @RequirePermission('products.edit', 'products.kits')
  @Patch('products/:id')
  @TenantRoles(...ALL)
  async patchProduct(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      sellWithoutStock?: boolean
      sellWithoutStockOverride?: 'INHERIT' | 'YES' | 'NO'
      status?: 'ACTIVE' | 'ARCHIVED'
      title?: string
      description?: string | null
      categoryId?: string | null
      suggestedProductIds?: string[]
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (body?.suggestedProductIds !== undefined && !Array.isArray(body.suggestedProductIds)) {
      throw new BadRequestException(apiMessage('common.invalid', { field: 'suggestedProductIds' }))
    }
    if (
      body?.sellWithoutStock == null &&
      body?.sellWithoutStockOverride == null &&
      body?.status == null &&
      body?.title == null &&
      body?.description === undefined &&
      body?.categoryId === undefined &&
      body?.suggestedProductIds === undefined
    ) {
      throw new BadRequestException(apiMessage('inventory.nothingToUpdate'))
    }
    if (body.status != null && body.status !== 'ACTIVE' && body.status !== 'ARCHIVED') {
      throw new BadRequestException(apiMessage('common.invalid', { field: 'status' }))
    }
    return this.products.patchProduct(
      tenantId,
      id,
      {
        ...(body.sellWithoutStock != null ? { sellWithoutStock: Boolean(body.sellWithoutStock) } : {}),
        ...(body.sellWithoutStockOverride === 'INHERIT' ||
        body.sellWithoutStockOverride === 'YES' ||
        body.sellWithoutStockOverride === 'NO'
          ? { sellWithoutStockOverride: body.sellWithoutStockOverride }
          : {}),
        ...(body.status != null ? { status: body.status } : {}),
        ...(body.title != null ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
        ...(body.suggestedProductIds !== undefined ? { suggestedProductIds: body.suggestedProductIds } : {}),
      },
      req.user.membershipRole ?? undefined,
    )
  }

  @RequirePermission('products.view', 'inventory.view')
  @Get('products-stock-policies')
  @TenantRoles(...ALL)
  async listStockPolicies(@Req() req: AuthedRequest, @Query('q') q?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.listForStockPolicies(tenantId, q)
  }

  @RequirePermission('products.view', 'inventory.view', 'orders.view', 'orders.view_assigned', 'confirmation.view', 'confirmation.view_assigned', 'confirmation.act', 'confirmation.edit_lines', 'warehouse.prep.view', 'warehouse.ready.view')
  @Get('variants/search')
  @TenantRoles(...ALL)
  async searchVariants(
    @Req() req: AuthedRequest,
    @Query('q') q?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('stockable') stockable?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!q?.trim()) return []
    return this.products.searchVariants(tenantId, q.trim(), {
      warehouseId: warehouseId || undefined,
      // Receiving, dotations and counts only deal with physical items, never quantity offers.
      stockable: stockable === '1' || stockable === 'true',
    })
  }

  @RequirePermission('warehouse.movements.view', 'inventory.view')
  @Get('variants/:id/movements')
  @TenantRoles(...ALL)
  async movements(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('type') type?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.listMovements(tenantId, id, type)
  }

  @RequirePermission('inventory.adjust', 'products.edit', 'products.kits')
  @Patch('variants/:id/reorder-point')
  @TenantRoles(...ALL)
  async reorderPoint(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { reorderPoint: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (body?.reorderPoint == null || body.reorderPoint < 0) {
      throw new BadRequestException(apiMessage('common.invalid', { field: 'reorderPoint' }))
    }
    return this.products.setReorderPoint(tenantId, id, Math.floor(body.reorderPoint))
  }

  @RequirePermission('products.edit', 'products.kits', 'inventory.adjust')
  @Patch('variants/:id')
  @TenantRoles(...ALL)
  async patchVariant(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { sku?: string | null; costPrice?: number | null; price?: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (body?.sku === undefined && body?.costPrice === undefined && body?.price === undefined) {
      throw new BadRequestException(apiMessage('inventory.skuCostOrPriceRequired'))
    }
    return this.products.patchVariant(
      tenantId,
      id,
      {
        ...(body.sku !== undefined ? { sku: body.sku } : {}),
        ...(body.costPrice !== undefined ? { costPrice: body.costPrice } : {}),
        ...(body.price !== undefined ? { price: body.price } : {}),
      },
      req.user.membershipRole ?? undefined,
    )
  }

  // ── Catégories catalogue (Produits → Catégories) ──────────────────────
  @RequirePermission('products.view')
  @Get('categories')
  @TenantRoles(...ALL)
  async listCategories(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.categories.list(tenantId)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('categories/assign')
  @TenantRoles(...ALL)
  async assignCategory(
    @Req() req: AuthedRequest,
    @Body() body: { productIds?: string[]; categoryId?: string | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!Array.isArray(body?.productIds)) {
      throw new BadRequestException(apiMessage('common.required', { field: 'productIds' }))
    }
    return this.categories.assign(tenantId, body.productIds, body.categoryId ?? null)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('categories/import-shopify')
  @TenantRoles(...ALL)
  async importCategoriesFromShopify(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.categories.importFromShopify(tenantId)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('categories')
  @TenantRoles(...ALL)
  async createCategory(
    @Req() req: AuthedRequest,
    @Body() body: { name: string; parentId?: string | null; imageUrl?: string | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.categories.create(tenantId, body)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Patch('categories/:id')
  @TenantRoles(...ALL)
  async updateCategory(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { name?: string; parentId?: string | null; imageUrl?: string | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.categories.update(tenantId, id, body)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('categories/:id/archive')
  @TenantRoles(...ALL)
  async archiveCategory(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.categories.archive(tenantId, id)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('categories/:id/restore')
  @TenantRoles(...ALL)
  async restoreCategory(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.categories.restore(tenantId, id)
  }

  // ── Synchronisation du stock par connexion (Produits → Sync stock) ────
  @RequirePermission('inventory.view')
  @Get('stock-sync')
  @TenantRoles(...ALL)
  async listStockSync(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.stockSync.list(tenantId)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Patch('stock-sync/:connectionId')
  @TenantRoles(...ALL)
  async setStockSyncEnabled(
    @Req() req: AuthedRequest,
    @Param('connectionId') connectionId: string,
    @Body() body: { enabled?: boolean },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (typeof body?.enabled !== 'boolean') {
      throw new BadRequestException(apiMessage('inventory.enabledBooleanRequired'))
    }
    return this.stockSync.setEnabled(tenantId, connectionId, body.enabled)
  }

  /** Active / coupe l’envoi du stock After Lead vers cette boutique. */
  @RequirePermission('products.edit', 'products.kits')
  @Patch('stock-sync/:connectionId/push')
  @TenantRoles(...ALL)
  async setStockPushEnabled(
    @Req() req: AuthedRequest,
    @Param('connectionId') connectionId: string,
    @Body() body: { enabled?: boolean },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (typeof body?.enabled !== 'boolean') {
      throw new BadRequestException(apiMessage('inventory.enabledBooleanRequired'))
    }
    await this.stockPush.setPushEnabled(tenantId, connectionId, body.enabled)
    const rows = await this.stockSync.list(tenantId)
    return rows.find((r) => r.connectionId === connectionId)
  }

  /** Associe les emplacements boutique → emplacements After Lead. */
  @RequirePermission('products.edit', 'products.kits')
  @Patch('stock-sync/:connectionId/locations')
  @TenantRoles(...ALL)
  async setStockPushLocations(
    @Req() req: AuthedRequest,
    @Param('connectionId') connectionId: string,
    @Body() body: { mappings?: Record<string, string> },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.mappings || typeof body.mappings !== 'object') {
      throw new BadRequestException(apiMessage('inventory.mappingsObjectRequired'))
    }
    await this.stockPush.setLocationMappings(tenantId, connectionId, body.mappings)
    const rows = await this.stockSync.list(tenantId)
    return rows.find((r) => r.connectionId === connectionId)
  }

  /** Reconcile immédiate : repousse toutes les quantités de la boutique. */
  @RequirePermission('products.edit', 'products.kits')
  @Post('stock-sync/:connectionId/push-now')
  @TenantRoles(...ALL)
  async pushStockNow(@Req() req: AuthedRequest, @Param('connectionId') connectionId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const summary = await this.stockPush.pushConnectionNow(tenantId, connectionId, {
      force: true,
    })
    const rows = await this.stockSync.list(tenantId)
    return { ...summary, row: rows.find((r) => r.connectionId === connectionId) }
  }

  // ── Synchronisation catalogue (remplace « Produits à lier ») ──────────
  @RequirePermission('products.view')
  @Get('catalog-sync/overview')
  @TenantRoles(...ALL)
  async catalogSyncOverview(
    @Req() req: AuthedRequest,
    @Query('connectionId') connectionId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const statusFilter =
      status === 'linked' || status === 'unlinked' || status === 'failed' ? status : undefined
    return this.catalogOverview.overview(tenantId, {
      connectionId: connectionId || undefined,
      status: statusFilter,
      q,
    })
  }

  @RequirePermission('products.view')
  @Get('unmapped')
  @TenantRoles(...ALL)
  async unmapped(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.listUnmapped(tenantId)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('mappings/:id/link')
  @TenantRoles(...ALL)
  async linkMapping(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { variantId: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.variantId) throw new BadRequestException(apiMessage('common.required', { field: 'variantId' }))
    return this.products.mapToVariant({
      tenantId,
      mappingId: id,
      variantId: body.variantId,
      role: req.user.membershipRole as MembershipRole,
    })
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('order-lines/backfill')
  @TenantRoles(...ALL)
  async backfillOrderLines(
    @Req() req: AuthedRequest,
    @Body() body?: { dryRun?: boolean },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.orderLineBackfill.backfillOrderLineMappings(tenantId, {
      dryRun: body?.dryRun ?? false,
      reconcileReservations: true,
    })
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('unmapped/link-group')
  @TenantRoles(...ALL)
  async linkOrderLineGroup(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      variantId: string
      connectionId?: string | null
      externalVariantId?: string | null
      sku?: string | null
      title?: string | null
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.variantId) throw new BadRequestException(apiMessage('common.required', { field: 'variantId' }))
    return this.products.linkOrderLineGroup({
      tenantId,
      variantId: body.variantId,
      connectionId: body.connectionId,
      externalVariantId: body.externalVariantId,
      sku: body.sku,
      title: body.title,
      role: req.user.membershipRole as MembershipRole,
    })
  }

  @RequirePermission('inventory.adjust')
  @Post('receive')
  @TenantRoles(...ALL)
  async receive(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      lines: Array<{ variantId: string; qty: number; unitCost?: number | null; locationId?: string | null }>
      reason?: string
      warehouseId?: string
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.lines?.length) throw new BadRequestException(apiMessage('common.required', { field: 'lines' }))
    const t0 = Date.now()
    await this.stock.receive({
      tenantId,
      lines: body.lines,
      reason: body.reason,
      actorUserId: req.user.sub,
      type: 'RECEIVE',
      warehouseId: body.warehouseId,
    })
    return { ok: true, elapsedMs: Date.now() - t0 }
  }

  @RequirePermission('inventory.view', 'inventory.adjust')
  @Get('receive/recent')
  @TenantRoles(...ALL)
  async recentReceipts(@Req() req: AuthedRequest, @Query('warehouseId') warehouseId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.listTenantMovements({
      tenantId,
      kinds: 'RECEIVE_SUPPLIER',
      warehouseId: warehouseId || undefined,
      page: 1,
      pageSize: 20,
    })
  }

  /** « Compter » sheet: countable shelf locations + bag formats of one product in one warehouse. */
  @RequirePermission('warehouse.counts.view', 'inventory.adjust')
  @Get('stock/count-sheet')
  @TenantRoles(...ALL)
  async countSheet(
    @Req() req: AuthedRequest,
    @Query('warehouseId') warehouseId: string,
    @Query('variantId') variantId: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, warehouseId)
    return this.stockCount.sheet(tenantId, warehouseId, variantId)
  }

  /** « Compter » : counted loose units per location + bags per format → ADJUST of the differences. */
  @RequirePermission('warehouse.counts.view', 'inventory.adjust')
  @Post('stock/count')
  @TenantRoles(...ALL)
  async count(@Req() req: AuthedRequest, @Body() body: StockCountInput) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertWarehouse(req, tenantId, body?.warehouseId)
    return this.stockCount.apply(tenantId, req.user.sub, body)
  }

  @RequirePermission('inventory.adjust')
  @Post('adjust')
  @TenantRoles(...ALL)
  async adjust(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      lines: Array<{ variantId: string; qty: number }>
      reason: string
      warehouseId?: string
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.reason?.trim()) throw new BadRequestException(apiMessage('inventory.reasonRequired'))
    if (!body?.lines?.length) throw new BadRequestException(apiMessage('common.required', { field: 'lines' }))
    await this.assertWarehouse(
      req,
      tenantId,
      body.warehouseId ?? (await this.warehouses.getDefaultWarehouse(tenantId))?.id,
    )
    await this.stock.receive({
      tenantId,
      lines: body.lines,
      reason: body.reason.trim(),
      actorUserId: req.user.sub,
      type: 'ADJUST',
      warehouseId: body.warehouseId,
    })
    return { ok: true }
  }

  @RequirePermission('inventory.adjust')
  @Post('transfer')
  @TenantRoles(...ALL)
  async transfer(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      fromWarehouseId: string
      toWarehouseId: string
      lines: Array<{ variantId: string; qty: number }>
      reason?: string
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.fromWarehouseId || !body?.toWarehouseId) {
      throw new BadRequestException(apiMessage('common.requiredFields', { fields: 'fromWarehouseId, toWarehouseId' }))
    }
    if (!body?.lines?.length) throw new BadRequestException(apiMessage('common.required', { field: 'lines' }))
    await this.assertWarehouse(req, tenantId, body.fromWarehouseId)
    await this.assertWarehouse(req, tenantId, body.toWarehouseId)
    return this.stock.transfer({
      tenantId,
      fromWarehouseId: body.fromWarehouseId,
      toWarehouseId: body.toWarehouseId,
      lines: body.lines,
      reason: body.reason,
      actorUserId: req.user.sub,
    })
  }

  // ── Règles de stock (Réglages → Workflow des commandes) ──────────────────
  @RequirePermission('settings.workflow', 'inventory.view')
  @Get('stock-rules')
  @TenantRoles(...ALL)
  async listStockRules(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.stockRules.listViews(tenantId)
  }

  @RequirePermission('settings.workflow')
  @Post('stock-rules')
  @TenantRoles(...MANAGE)
  async createStockRule(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      triggerStageId?: string | null
      triggerStatus?: string | null
      action: string
      fromBucket?: string | null
      toBucket?: string | null
      undoPrevious?: boolean
      enabled?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.stockRules.createRule(tenantId, body as never)
  }

  @RequirePermission('settings.workflow')
  @Patch('stock-rules/:id')
  @TenantRoles(...MANAGE)
  async updateStockRule(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.stockRules.updateRule(tenantId, id, body as never)
  }

  @RequirePermission('settings.workflow')
  @Delete('stock-rules/:id')
  @TenantRoles(...MANAGE)
  async deleteStockRule(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.stockRules.deleteRule(tenantId, id)
  }

  /** Déplacement libre entre compartiments (contrôle qualité, rebut…). */
  @RequirePermission('inventory.adjust')
  @Post('levels/bucket-move')
  @TenantRoles(...ALL)
  async bucketMove(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      variantId: string
      warehouseId?: string | null
      fromBucket: string
      toBucket: string
      qty: number
      reason?: string
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.variantId || !body?.fromBucket || !body?.toBucket) {
      throw new BadRequestException(apiMessage('common.requiredFields', { fields: 'variantId, fromBucket, toBucket' }))
    }
    return this.stock.moveBucketStock({
      tenantId,
      variantId: body.variantId,
      warehouseId: body.warehouseId,
      fromBucket: body.fromBucket,
      toBucket: body.toBucket,
      qty: Number(body.qty),
      actorUserId: req.user.sub,
      reason: body.reason,
    })
  }

  @RequirePermission('inventory.view', 'orders.view')
  @Get('orders/:orderId/warehouse-options')
  @TenantRoles(...ALL)
  async orderWarehouseOptions(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.stock.listWarehouseOptionsForOrder(tenantId, orderId)
  }

  /** Pré-vérification du dialogue « Envoyer en préparation » (stock par entrepôt). */
  @RequirePermission('inventory.view', 'orders.edit', 'shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('orders/prepare-preview')
  @TenantRoles(...ALL)
  async preparePreview(
    @Req() req: AuthedRequest,
    @Body() body: { orderIds?: string[]; targetWarehouseId?: string | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const orderIds = Array.isArray(body?.orderIds) ? body.orderIds.filter(Boolean) : []
    if (orderIds.length === 0) throw new BadRequestException(apiMessage('common.required', { field: 'orderIds' }))
    if (orderIds.length > 500) throw new BadRequestException(apiMessage('inventory.max500Orders'))
    return this.stock.previewOrdersWarehouse(
      tenantId,
      orderIds,
      body?.targetWarehouseId ?? null,
    )
  }

  /**
   * Forcer le stock manquant avant préparation (OWNER / TENANT_ADMIN) :
   * ADJUST des quantités manquantes + audit.
   */
  @RequirePermission('inventory.adjust', 'orders.edit', 'shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('orders/prepare-force-stock')
  @TenantRoles(...MANAGE)
  async prepareForceStock(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      orderIds?: string[]
      warehouseId?: string
      reason?: string
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const orderIds = Array.isArray(body?.orderIds) ? body.orderIds.filter(Boolean) : []
    if (orderIds.length === 0) throw new BadRequestException(apiMessage('common.required', { field: 'orderIds' }))
    if (!body?.warehouseId?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'warehouseId' }))
    if (!body?.reason?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'reason' }))
    return this.stock.forceMissingStockForPrepare({
      tenantId,
      orderIds,
      warehouseId: body.warehouseId.trim(),
      reason: body.reason.trim(),
      actorUserId: req.user.sub,
    })
  }

  @RequirePermission('inventory.adjust', 'orders.edit')
  @Post('orders/:orderId/warehouse')
  @TenantRoles(...ALL)
  async changeOrderWarehouse(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body() body: { warehouseId: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.warehouseId) throw new BadRequestException(apiMessage('common.required', { field: 'warehouseId' }))
    return this.stock.changeOrderWarehouse({
      tenantId,
      orderId,
      warehouseId: body.warehouseId,
      actorUserId: req.user.sub,
    })
  }

  @RequirePermission(...PAGE_VIEW_READ_KEYS, 'settings.inventory')
  @Get('settings')
  @TenantRoles(...ALL)
  async settings(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.stock.getSettings(tenantId)
  }

  @RequirePermission('settings.inventory', 'settings.workflow')
  @Patch('settings')
  @TenantRoles(...ALL)
  async patchSettings(
    @Req() req: AuthedRequest,
    @Body()
    body: Partial<{
      allowConfirmUnmapped: boolean
      defaultReorderPoint: number
      lowStockNotify: boolean
      channelInventoryLocationId: string | null
      warehouseSelectionMode: WarehouseSelectionMode | 'DEFAULT' | 'PRIORITY' | 'PROXIMITY'
      manualOrderStageId: string | null
      manualOrderShippingFee: number
      addShippingToFreeChannelOrders: boolean
      allowConfirmWithoutParcel: boolean
      blockOrdersWithoutStockBeforeConfirm: boolean
      sellWithoutStockMode: 'NEVER' | 'ALWAYS' | 'FOLLOW_SHOPIFY'
      qcAlertHours: number
      warehouseReleaseMode: 'AUTO_ON_CONFIRM' | 'BATCH_SCHEDULE' | 'MANUAL'
      warehouseReleaseTimes: string[]
    }>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.stock.patchSettings(tenantId, body, req.user.membershipRole ?? undefined, {
      userId: req.user.sub,
      role: req.user.membershipRole ?? null,
    })
  }

  /** Articles bloqués en contrôle qualité (variante × entrepôt, âge FIFO). */
  @RequirePermission('inventory.view')
  @Get('qc-items')
  @TenantRoles(...ALL)
  async qcItems(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.qcStock.listQcItems(tenantId)
  }

  @RequirePermission('settings.inventory')
  @Get('settings/reservation-mode/preview')
  @TenantRoles(...ALL)
  async reservationModePreview(
    @Req() req: AuthedRequest,
    @Query('to') to?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const mode = to === 'PARCEL_ONLY' ? 'PARCEL_ONLY' : to === 'SHELF' ? 'SHELF' : null
    if (!mode) throw new BadRequestException(apiMessage('inventory.reservationModeInvalid'))
    return this.reservationMode.preview(tenantId, mode)
  }

  @RequirePermission('settings.inventory')
  @Post('settings/reservation-mode')
  @TenantRoles(...ALL)
  async switchReservationMode(
    @Req() req: AuthedRequest,
    @Body() body: { to: 'SHELF' | 'PARCEL_ONLY' },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (body?.to !== 'SHELF' && body?.to !== 'PARCEL_ONLY') {
      throw new BadRequestException(apiMessage('inventory.reservationModeInvalid'))
    }
    return this.reservationMode.apply({
      tenantId,
      to: body.to,
      role: req.user.membershipRole ?? undefined,
      actorUserId: req.user.sub,
    })
  }

  /** What « Emplacements (zones & casiers) » OFF would move and close (nothing is written). */
  @RequirePermission('settings.inventory')
  @Get('settings/wms/disable-preview')
  @TenantRoles(...ALL)
  async wmsDisablePreview(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.wmsDisable.preview(tenantId, req.user.membershipRole ?? undefined)
  }

  /** ON → OFF: bin stock to STOCK-GENERAL, open putaway / pick tasks closed, one transaction. */
  @RequirePermission('settings.inventory')
  @Post('settings/wms/disable')
  @TenantRoles(...ALL)
  async wmsDisableApply(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const result = await this.wmsDisable.apply({
      tenantId,
      role: req.user.membershipRole ?? undefined,
      actorUserId: req.user.sub,
    })
    return { ...result, settings: await this.inventorySettings.getSettings(tenantId) }
  }

  @RequirePermission('settings.inventory')
  @Get('settings/reservation-mode/job')
  @TenantRoles(...ALL)
  async reservationModeJob(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return { job: await this.reservationMode.getJob(tenantId) }
  }

  @RequirePermission('settings.inventory')
  @Post('settings/switch-source')
  @TenantRoles(...ALL)
  async switchSource(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      toMode: 'AFTER_LEAD' | 'CHANNEL'
      masterConnectionId?: string
      afterLeadSeed?: 'copy' | 'zero'
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.toMode) throw new BadRequestException(apiMessage('common.required', { field: 'toMode' }))
    const toMode =
      body.toMode === 'CHANNEL' ? StockSourceMode.CHANNEL : StockSourceMode.AFTER_LEAD

    if (toMode === StockSourceMode.CHANNEL) {
      if (!body.masterConnectionId) {
        throw new BadRequestException(apiMessage('common.required', { field: 'masterConnectionId' }))
      }
      const conn = await this.connections.getOwned(tenantId, body.masterConnectionId)
      const adapter = this.registry.tryGet(conn.provider)
      if (!adapter?.capabilities.inventory.read) {
        throw new BadRequestException(
          apiMessage('inventory.connectionNoStockRead', { name: conn.name }),
        )
      }
      // Catalogue sans écraser le stock (répartition par location ensuite).
      if (conn.provider === 'shopify') {
        await this.shopifyCatalog.importConnection(conn, { importChannelStock: false })
      } else if (adapter.syncCatalog) {
        await adapter.syncCatalog(conn, { importChannelStock: false })
      }
    }

    const result = await this.inventorySettings.switchSource({
      tenantId,
      role: req.user.membershipRole ?? undefined,
      actorUserId: req.user.sub,
      actorEmail: req.user.email,
      toMode,
      masterConnectionId: body.masterConnectionId,
      afterLeadSeed: body.afterLeadSeed ?? 'copy',
      deferChannelStockImport: toMode === StockSourceMode.CHANNEL,
    })

    if (toMode === StockSourceMode.CHANNEL && body.masterConnectionId) {
      // 1) Sync WH depuis locations → 2) onHand par location sur le WH mappé
      const locations = await this.channelInventory.listLocationsForTenant(tenantId)
      await this.warehouses.syncFromChannelLocations(tenantId, locations)
      const byLoc = await this.channelInventory.fetchQtysByLocationForConnection(
        body.masterConnectionId,
      )
      const whs = await this.warehouses.list(tenantId)
      for (const loc of locations) {
        const locKey =
          normalizeExternalId(loc.id) || normalizeExternalId(loc.legacyId)
        const qtys = byLoc.get(locKey)
        if (!qtys?.size) continue
        const wh = whs.find((w) =>
          warehouseLocationMatches(w.externalLocationId, loc.id, loc.legacyId),
        )
        if (!wh) continue
        for (const [variantId, target] of qtys) {
          await this.stock.applyChannelOnHandTarget({
            tenantId,
            variantId,
            targetOnHand: target,
            warehouseId: wh.id,
            reason: storedReason('shopSwitch', { name: loc.name }).reason,
            actorUserId: req.user.sub,
          })
        }
      }
    }

    return result
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('catalog/sync/:connectionId')
  @TenantRoles(...ALL)
  async syncCatalog(
    @Req() req: AuthedRequest,
    @Param('connectionId') connectionId: string,
    @Body() body?: { importChannelStock?: boolean; importShopifyStock?: boolean },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const conn = await this.connections.getOwned(tenantId, connectionId)
    const adapter = this.registry.tryGet(conn.provider)
    if (!adapter?.capabilities.catalog.sync) {
      throw new BadRequestException(
        apiMessage('inventory.catalogSyncUnsupported', { provider: adapter?.displayName ?? conn.provider }),
      )
    }
    const importStock = Boolean(body?.importChannelStock ?? body?.importShopifyStock)
    if (adapter.syncCatalog) {
      return adapter.syncCatalog(conn, { importChannelStock: importStock })
    }
    if (conn.provider === 'shopify') {
      return this.shopifyCatalog.importConnection(conn, { importChannelStock: importStock })
    }
    throw new BadRequestException(apiMessage('inventory.catalogSyncNotImplemented', { provider: conn.provider }))
  }

  /** Comparer stock boutique vs After Lead (OWNER / TENANT_ADMIN). */
  @RequirePermission('products.view')
  @Get('catalog/compare/:connectionId')
  @TenantRoles(...ALL)
  async compareCatalog(
    @Req() req: AuthedRequest,
    @Param('connectionId') connectionId: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const conn = await this.connections.getOwned(tenantId, connectionId)
    return this.catalogCompare.compareConnection(conn)
  }

  @RequirePermission('inventory.view')
  @Get('stock/variants')
  @TenantRoles(...ALL)
  async listStockVariants(
    @Req() req: AuthedRequest,
    @Query('q') q?: string,
    @Query('stock') stock?: string,
    @Query('connectionId') connectionId?: string,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('includeNonPhysical') includeNonPhysical?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertStoreFilter(req, tenantId, boutiqueId)
    const stockFilter =
      stock === 'in' || stock === 'low' || stock === 'out' || stock === 'all' ? stock : 'all'
    const sortKey =
      sort === 'available' || sort === 'name' || sort === 'lastMovement' ? sort : 'name'
    return this.products.listStockVariants({
      tenantId,
      q,
      stock: stockFilter,
      connectionId,
      boutiqueId: boutiqueId || undefined,
      warehouseId: warehouseId || undefined,
      sort: sortKey,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      includeNonPhysical:
        includeNonPhysical === '1' ||
        includeNonPhysical === 'true' ||
        includeNonPhysical === 'yes',
    })
  }

  @RequirePermission('inventory.view')
  @Get('stock/stats')
  @TenantRoles(...ALL)
  async stockStats(
    @Req() req: AuthedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('includeNonPhysical') includeNonPhysical?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.stockInventoryStats(tenantId, warehouseId || undefined, {
      includeNonPhysical:
        includeNonPhysical === '1' ||
        includeNonPhysical === 'true' ||
        includeNonPhysical === 'yes',
    })
  }

  @RequirePermission('warehouse.movements.view', 'inventory.view')
  @Get('movements')
  @TenantRoles(...ALL)
  async listMovementsLedger(
    @Req() req: AuthedRequest,
    @Query('type') type?: string,
    @Query('kinds') kinds?: string,
    @Query('q') q?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('actorUserId') actorUserId?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('variantId') variantId?: string,
    @Query('handoutId') handoutId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.products.listTenantMovements({
      tenantId,
      type,
      kinds,
      q,
      from,
      to,
      actorUserId,
      warehouseId: warehouseId || undefined,
      categoryId: categoryId || undefined,
      variantId: variantId || undefined,
      handoutId: handoutId || undefined,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    })
  }

  @RequirePermission('inventory.view')
  @Get('stock/levels')
  @TenantRoles(...ALL)
  async levels(
    @Req() req: AuthedRequest,
    @Query('variantIds') variantIds?: string,
    @Query('warehouseId') warehouseId?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = (variantIds ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const map = await this.stock.levelsForVariants(tenantId, ids, {
      warehouseId: warehouseId || undefined,
    })
    return Object.fromEntries(map)
  }

  @RequirePermission('inventory.view', 'inventory.adjust', 'confirmation.act', 'confirmation.view', 'confirmation.view_assigned', 'orders.view', 'orders.view_assigned')
  @Post('stock/preview')
  @TenantRoles(...ALL)
  async previewStock(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      shippingGov?: string | null
      lines: Array<{
        title?: string
        quantity: number
        unitPrice?: number
        variantId?: string | null
        mappingStatus?: 'MAPPED' | 'UNMAPPED'
      }>
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.lines?.length) throw new BadRequestException(apiMessage('common.required', { field: 'lines' }))
    return this.stock.previewOrderLines(
      tenantId,
      body.lines.map((l) => ({
        title: l.title ?? '',
        quantity: l.quantity,
        unitPrice: l.unitPrice ?? 0,
        variantId: l.variantId,
        mappingStatus: l.mappingStatus,
      })),
      { shippingGov: body.shippingGov },
    )
  }

  @RequirePermission('products.edit', 'products.kits', 'inventory.adjust')
  @Post('import-csv')
  @TenantRoles(...ALL)
  async importCsv(
    @Req() req: AuthedRequest,
    @Body() body: { csv?: string; reason?: string; warehouseId?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.csv?.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'csv' }))
    const rows = parseSkuQtyCsv(body.csv)
    return this.stock.importCsvBySku({
      tenantId,
      rows,
      actorUserId: req.user.sub,
      reason: body.reason?.trim() || 'import_csv',
      warehouseId: body.warehouseId,
    })
  }

  @RequirePermission('products.edit', 'products.kits')
  @Patch('variants/:id/bundle')
  @TenantRoles(...ALL)
  async setBundle(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      components: Array<{ componentVariantId: string; qty: number; free?: boolean }>
      applyToOpenOrders?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!Array.isArray(body?.components)) throw new BadRequestException(apiMessage('common.required', { field: 'components' }))
    const previous = await this.kitSnapshot.countOpenOrders(tenantId, id)
    const current = await this.kitSnapshot.catalogSnapshot(tenantId, id)
    if (current.length && body.components.length) {
      await this.kitSnapshot.assertApplyChoice(tenantId, id, body.applyToOpenOrders)
    }
    const saved = await this.products.setBundleComponents({
      tenantId,
      bundleVariantId: id,
      components: body.components,
      source: 'MANUAL',
    })
    if (body.applyToOpenOrders) {
      await this.kitSnapshot.resnapshotOpenOrders({
        tenantId,
        variantId: id,
        actorUserId: req.user.sub,
      })
    } else if (!current.length) {
      await this.kitSnapshot.stampMissingSnapshots(tenantId, id)
    }
    await this.kitSnapshot.auditComposition({
      tenantId,
      actorUserId: req.user.sub,
      variantId: id,
      openOrderCount: previous,
      applyToOpenOrders: Boolean(body.applyToOpenOrders),
      components: body.components,
    })
    return saved
  }

  // ——— Quantity offers ("1 pièce / 2 pièces / 3 pièces" = variants of ONE physical item) ———

  // ——— Offres de quantité: candidates found by the SKU rules, reviewed in bulk (never converted silently) ———

  @RequirePermission('products.view', 'inventory.view')
  @Get('quantity-offers/candidates')
  @TenantRoles(...ALL)
  async offerCandidates_list(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.offerCandidates.list(tenantId)
  }

  @RequirePermission('products.view', 'inventory.view')
  @Get('quantity-offers/candidates/count')
  @TenantRoles(...ALL)
  async offerCandidates_count(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.offerCandidates.count(tenantId)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('quantity-offers/candidates/confirm')
  @TenantRoles(...ALL)
  async offerCandidates_confirm(@Req() req: AuthedRequest, @Body() body: { rows?: ConfirmCandidateRow[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.offerCandidates.confirm(tenantId, req.user.sub, body?.rows ?? [])
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('quantity-offers/candidates/ignore')
  @TenantRoles(...ALL)
  async offerCandidates_ignore(@Req() req: AuthedRequest, @Body() body: { variantIds?: string[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.offerCandidates.ignore(tenantId, body?.variantIds ?? [])
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('quantity-offers/candidates/channel/confirm')
  @TenantRoles(...ALL)
  async offerCandidates_confirmChannel(@Req() req: AuthedRequest, @Body() body: { rows?: ConfirmChannelRow[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.offerCandidates.confirmChannel(tenantId, body?.rows ?? [])
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('quantity-offers/candidates/channel/ignore')
  @TenantRoles(...ALL)
  async offerCandidates_ignoreChannel(@Req() req: AuthedRequest, @Body() body: { mappingIds?: string[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.offerCandidates.ignoreChannel(tenantId, body?.mappingIds ?? [])
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('quantity-offers/candidates/reset-ignored')
  @TenantRoles(...ALL)
  async offerCandidates_resetIgnored(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.offerCandidates.resetIgnored(tenantId)
  }

  // ——— Conflits SKU: same SKU on several physical items that are not a consistent quantity offer ———

  @RequirePermission('products.view', 'inventory.view')
  @Get('sku-conflicts')
  @TenantRoles(...ALL)
  async skuConflicts_list(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.skuConflicts.list(tenantId)
  }

  @RequirePermission('products.view', 'inventory.view')
  @Get('sku-conflicts/count')
  @TenantRoles(...ALL)
  async skuConflicts_count(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.skuConflicts.count(tenantId)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('sku-conflicts/same')
  @TenantRoles(...ALL)
  async skuConflicts_same(@Req() req: AuthedRequest, @Body() body: ResolveSameInput) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.skuConflicts.resolveSame(tenantId, req.user.sub, body)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('sku-conflicts/different')
  @TenantRoles(...ALL)
  async skuConflicts_different(@Req() req: AuthedRequest, @Body() body: ResolveDifferentInput) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.skuConflicts.resolveDifferent(tenantId, body)
  }

  @RequirePermission('products.view', 'inventory.view')
  @Get('products/:id/quantity-offers')
  @TenantRoles(...ALL)
  async quantityOffersOverview(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.quantityOffers.overview(tenantId, id)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('products/:id/quantity-offers')
  @TenantRoles(...ALL)
  async applyQuantityOffers(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: ApplyOffersInput,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!Array.isArray(body?.offers)) throw new BadRequestException(apiMessage('common.required', { field: 'offers' }))
    return this.quantityOffers.apply(tenantId, req.user.sub, id, body)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Delete('variants/:id/quantity-offer')
  @TenantRoles(...ALL)
  async removeQuantityOffer(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.quantityOffers.remove(tenantId, id)
  }

  @RequirePermission('products.view', 'inventory.view')
  @Get('packs')
  @TenantRoles(...ALL)
  async listPacks(
    @Req() req: AuthedRequest,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('q') q?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (warehouseId) await this.assertWarehouse(req, tenantId, warehouseId)
    await this.assertStoreFilter(req, tenantId, boutiqueId)
    return this.packs.list(tenantId, { boutiqueId, warehouseId, q })
  }

  @RequirePermission('products.view', 'inventory.view')
  @Get('packs/candidates')
  @TenantRoles(...ALL)
  async listKitCandidates(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.kitCandidates.list(tenantId)
  }

  @RequirePermission('products.view', 'inventory.view')
  @Get('packs/candidates/count')
  @TenantRoles(...ALL)
  async countKitCandidates(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.kitCandidates.count(tenantId)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('packs/candidates/ignore')
  @TenantRoles(...MANAGERS)
  async ignoreKitCandidates(@Req() req: AuthedRequest, @Body() body: { variantIds: string[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.kitCandidates.ignore(tenantId, body?.variantIds ?? [])
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('packs/define')
  @TenantRoles(...MANAGERS)
  async definePack(
    @Req() req: AuthedRequest,
    @Body() body: { variantId: string; components: Array<{ componentVariantId: string; qty: number; free?: boolean }> },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const row = await this.packs.define(tenantId, req.user.sub, body)
    await this.kitCandidates.afterKitDefined(tenantId, body.variantId)
    return row
  }

  @RequirePermission('products.view', 'inventory.view')
  @Get('packs/:id')
  @TenantRoles(...ALL)
  async getPack(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('warehouseId') warehouseId?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (warehouseId) await this.assertWarehouse(req, tenantId, warehouseId)
    return this.packs.get(tenantId, id, warehouseId)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Post('packs')
  @TenantRoles(...MANAGERS)
  async createPack(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      title: string
      boutiqueId: string
      sku?: string | null
      barcode?: string | null
      price: number
      compareAtPrice?: number | null
      imageUrl?: string | null
      components: Array<{ componentVariantId: string; qty: number; free?: boolean }>
      active?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.packs.create(tenantId, req.user.sub, body)
  }

  @RequirePermission('products.edit', 'products.kits')
  @Patch('packs/:id')
  @TenantRoles(...MANAGERS)
  async updatePack(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      title?: string
      boutiqueId?: string
      sku?: string | null
      barcode?: string | null
      price?: number
      compareAtPrice?: number | null
      imageUrl?: string | null
      components?: Array<{ componentVariantId: string; qty: number; free?: boolean }>
      active?: boolean
      applyToOpenOrders?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.packs.update(tenantId, id, req.user.sub, body)
  }
}

/** CSV: SKU,qty[,warehouse] (header optionnel). */
function parseSkuQtyCsv(
  raw: string,
): Array<{ sku: string; qty: number; warehouseCode?: string | null }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const rows: Array<{ sku: string; qty: number; warehouseCode?: string | null }> = []
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i]!.split(/[,;\t]/).map((p) => p.trim().replace(/^["']|["']$/g, ''))
    if (parts.length < 2) continue
    const [a, b, c] = parts
    if (i === 0 && /sku/i.test(a!) && /qty|quant/i.test(b!)) continue
    const qty = Number(b)
    if (!a || !Number.isFinite(qty) || qty === 0) continue
    rows.push({
      sku: a,
      qty,
      warehouseCode: c?.trim() || null,
    })
  }
  return rows
}
