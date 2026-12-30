import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { MembershipRole } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { apiMessage } from '../common/api-text'
import { Public } from '../common/decorators/public.decorator'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { WarehouseAccessService } from './warehouse-access.service'
import { ProductsService } from './products.service'
import { WmsHandoutService, type FinishInput } from './wms-handout.service'
import { WmsLabelService } from './wms-label.service'
import { normalizePrepackLines } from './wms-prepack-match'
import { WmsPhotoStorageService } from './wms-photo-storage.service'
import { WmsPrepackService } from './wms-prepack.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const WMS_OPS = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
  MembershipRole.PREPARATEUR,
] as const

const MANAGE = 'warehouse.ready.plan'

/** Dotations préparateurs + modèles et stock de colis prêts. */
@Controller('inventory/wms/handouts')
export class WmsHandoutController {
  constructor(
    private readonly handouts: WmsHandoutService,
    private readonly products: ProductsService,
    private readonly prepack: WmsPrepackService,
    private readonly photos: WmsPhotoStorageService,
    private readonly labels: WmsLabelService,
    private readonly warehouseAccess: WarehouseAccessService,
    private readonly tenantContext: TenantContextService,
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
      warehouseIds: filter === undefined ? null : typeof filter === 'string' ? [filter] : filter.in,
    }
  }

  /** Managers act on any handout of their warehouses; a worker only reads / declares on his own. */
  private async access(req: AuthedRequest, id: string) {
    const { tenantId, userId, who } = await this.ctx(req)
    const canManage = await this.warehouseAccess.hasPermission(who, MANAGE)
    const h = await this.handouts.detail(tenantId, id)
    if (canManage) await this.warehouseAccess.assertFor(who, h.warehouse.id)
    else if (h.worker.userId !== userId) throw new ForbiddenException(apiMessage('handout.notYours'))
    return { tenantId, userId, canManage }
  }

  // ——— Signed photo (no JWT: <img> tags) ———

  @Public()
  @SkipTenantCheck()
  @Get('photos/file')
  file(@Query('key') key: string, @Query('exp') exp: string, @Query('sig') sig: string, @Res() res: Response) {
    const stream = this.photos.openSigned(key, Number(exp), sig)
    res.type(key.split('.').pop() ?? 'jpg')
    res.setHeader('Cache-Control', 'private, max-age=3600')
    stream.pipe(res)
  }

  // ——— Worker ———

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.prep.pack', 'warehouse.prep.pick', 'warehouse.locations.view', 'warehouse.prep.view')
  @TenantRoles(...WMS_OPS)
  @Get('mine')
  async mine(@Req() req: AuthedRequest) {
    const { tenantId, userId } = await this.ctx(req)
    return this.handouts.mine(tenantId, userId)
  }

  // ——— Templates ———

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.prep.pack', 'warehouse.prep.pick', 'warehouse.locations.view', 'warehouse.prep.view', 'warehouse.ready.view', 'inventory.view')
  @TenantRoles(...WMS_OPS)
  @Get('templates')
  async templates(@Req() req: AuthedRequest, @Query('all') all?: string) {
    const { tenantId, warehouseIds } = await this.scopeIds(req)
    return this.prepack.listTemplates(tenantId, { warehouseIds, includeInactive: all === '1' })
  }

  /** Pack formats of variants (Unité + one per offer, created on demand) + ready-parcel stock. Internal: no setup screen. */
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.ready.view', 'inventory.view')
  @TenantRoles(...WMS_OPS)
  @Get('pack-formats')
  async packFormats(@Req() req: AuthedRequest, @Query('variantIds') variantIds?: string) {
    const { tenantId } = await this.ctx(req)
    const ids = (variantIds ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 100)
    return this.prepack.packFormatsView(tenantId, ids)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Get('templates/suggestions')
  async suggestions(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.prepack.suggestions(tenantId)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Post('templates/ensure-missing')
  async ensureMissingTemplates(@Req() req: AuthedRequest) {
    const { tenantId, userId } = await this.ctx(req)
    return this.prepack.ensureMissingTemplates(tenantId, userId)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Post('templates')
  async createTemplate(
    @Req() req: AuthedRequest,
    @Body() body: { name?: string | null; lines: Array<{ variantId: string; qty: number }> },
  ) {
    const { tenantId, userId } = await this.ctx(req)
    // « Colis mixte » only: single-product bag formats come from the product's quantity offers (see syncFormats).
    const lines = normalizePrepackLines(Array.isArray(body?.lines) ? body.lines : [])
    if (lines.length === 1) throw new BadRequestException(apiMessage('prepack.templateMixedOnly'))
    return this.prepack.createTemplate(tenantId, userId, { ...body, lines })
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Patch('templates/:id')
  async updateTemplate(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { name?: string | null; active?: boolean },
  ) {
    const { tenantId } = await this.ctx(req)
    return this.prepack.updateTemplate(tenantId, id, body)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.prep.pack', 'warehouse.prep.pick', 'shipping.print', 'warehouse.prep.view')
  @TenantRoles(...WMS_OPS)
  @Post('templates/:id/labels')
  async templateLabels(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { count?: number },
    @Res() res: Response,
  ) {
    const { tenantId } = await this.ctx(req)
    const pdf = await this.labels.templateLabelsPdf(tenantId, id, Number(body?.count ?? 1))
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'inline; filename="etiquettes-colis-prets.pdf"')
    return res.send(pdf)
  }

  // ——— Parcel stock ———

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.ready.view', 'inventory.view', 'warehouse.prep.pack')
  @TenantRoles(...WMS_OPS)
  @Get('prepack/stock')
  async prepackStock(@Req() req: AuthedRequest, @Query('warehouseId') warehouseId?: string) {
    const { tenantId, warehouseIds } = await this.scopeIds(req, warehouseId)
    return this.prepack.stockView(tenantId, warehouseIds)
  }

  /** Confirmed orders waiting for a ready bag (oldest first) + the demand per bag format. */
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'warehouse.ready.view', 'inventory.view', 'warehouse.prep.pack')
  @TenantRoles(...WMS_OPS)
  @Get('prepack/waiting')
  async prepackWaiting(@Req() req: AuthedRequest, @Query('warehouseId') warehouseId?: string) {
    const { tenantId, warehouseIds } = await this.scopeIds(req, warehouseId)
    return this.prepack.waitingToPack(tenantId, warehouseIds)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Post('prepack/unpack')
  async unpack(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      warehouseId: string
      templateId: string
      parcels: number
      toLocationId?: string | null
      damaged?: boolean
      reasonCode?: string | null
      note?: string | null
    },
  ) {
    const { tenantId, userId, who } = await this.ctx(req)
    await this.warehouseAccess.assertFor(who, body?.warehouseId)
    return this.prepack.unpack(tenantId, userId, body)
  }

  /** « Étiquette à retirer » done on put-back bags (all of the format, or `count`). */
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.prep.pack')
  @TenantRoles(...WMS_OPS)
  @Post('prepack/labels-removed')
  async labelsRemoved(
    @Req() req: AuthedRequest,
    @Body() body: { warehouseId: string; templateId: string; count?: number | null },
  ) {
    const { tenantId, who } = await this.ctx(req)
    await this.warehouseAccess.assertFor(who, body?.warehouseId)
    const count = body?.count == null ? undefined : Math.max(0, Math.trunc(Number(body.count)) || 0)
    return this.prepack.clearLabelsToRemove(tenantId, body.warehouseId, body.templateId, count)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('orders.view', 'orders.view_assigned', 'warehouse.prep.pack', 'warehouse.locations.view', 'warehouse.prep.view')
  @TenantRoles(...WMS_OPS)
  @Get('prepack/orders')
  async prepackForOrders(@Req() req: AuthedRequest, @Query('ids') ids?: string) {
    const { tenantId } = await this.ctx(req)
    const list = (ids ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 200)
    if (!list.length) return { items: {} }
    const orders = await this.prepack.ordersForAvailability(tenantId, list)
    const map = await this.prepack.availabilityForOrders(tenantId, orders)
    return { items: Object.fromEntries(map) }
  }

  // ——— Packer day metrics (Emballage) ———

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.prep.pack', 'warehouse.locations.view', 'warehouse.prep.view')
  @TenantRoles(...WMS_OPS)
  @Get('packer-stats')
  async packerStats(
    @Req() req: AuthedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('date') date?: string,
  ) {
    const { tenantId, warehouseIds } = await this.scopeIds(req, warehouseId)
    return this.handouts.packerStats(tenantId, warehouseIds, { date })
  }

  // ——— Handouts ———

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Get('sources')
  async sources(
    @Req() req: AuthedRequest,
    @Query('warehouseId') warehouseId: string,
    @Query('variantId') variantId: string,
  ) {
    const { tenantId, who } = await this.ctx(req)
    await this.warehouseAccess.assertFor(who, warehouseId)
    return this.handouts.sourceLocations(tenantId, warehouseId, variantId)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Get('workers')
  async workers(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.handouts.workers(tenantId)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Post('photos')
  async uploadPhoto(@Req() req: AuthedRequest, @Body() body: { mimeType?: string; contentBase64?: string }) {
    const { tenantId } = await this.ctx(req)
    return this.photos.put(tenantId, body)
  }

  /** Dotations still open after their shift (dashboard + Préparation alert). */
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.locations.view', 'warehouse.prep.view', 'inventory.view')
  @TenantRoles(...WMS_OPS)
  @Get('overdue')
  async overdue(@Req() req: AuthedRequest, @Query('warehouseId') warehouseId?: string) {
    const { tenantId, warehouseIds } = await this.scopeIds(req, warehouseId)
    return this.handouts.overdue(tenantId, warehouseIds)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.ready.view', MANAGE)
  @TenantRoles(...WMS_OPS)
  @Get()
  async list(
    @Req() req: AuthedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('date') date?: string,
    @Query('open') open?: string,
  ) {
    const { tenantId, warehouseIds } = await this.scopeIds(req, warehouseId)
    return this.handouts.list(tenantId, warehouseIds, { date, open: open === '1' || open === 'true' })
  }

  /** Paginated history of every handout in a date range. */
  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.ready.view', MANAGE)
  @TenantRoles(...WMS_OPS)
  @Get('history')
  async history(
    @Req() req: AuthedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('workerUserId') workerUserId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const { tenantId, warehouseIds } = await this.scopeIds(req, warehouseId)
    return this.handouts.history(tenantId, warehouseIds, {
      from,
      to,
      workerUserId,
      status,
      q,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    })
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Post()
  async open(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      warehouseId: string
      workerUserId: string
      lines: Array<{ variantId: string; qty: number; fromLocationId?: string | null; packAs?: number | null; packPlan?: Array<{ size: number; bags: number }> | null }>
      clientMutationId?: string
      /** The manager confirmed taking units that are reserved for orders. */
      allowReserved?: boolean
      packPlanMixed?: Array<{ templateId: string; parcels: number }> | null
      shift?: 'morning' | 'afternoon'
      shiftDate?: string
    },
  ) {
    const { tenantId, userId, who } = await this.ctx(req)
    await this.warehouseAccess.assertFor(who, body?.warehouseId)
    return this.handouts.open(tenantId, userId, body)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.prep.pack', 'warehouse.prep.pick', 'warehouse.locations.view', 'warehouse.prep.view', 'warehouse.ready.view')
  @TenantRoles(...WMS_OPS)
  @Get(':id')
  async detail(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId } = await this.access(req, id)
    const [detail, movements] = await Promise.all([
      this.handouts.detail(tenantId, id),
      this.products.listTenantMovements({ tenantId, handoutId: id, page: 1, pageSize: 200 }),
    ])
    return { ...detail, movements: movements.items, movementsTotal: movements.total }
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Post(':id/lines')
  async addLines(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      lines: Array<{ variantId: string; qty: number; fromLocationId?: string | null; packAs?: number | null; packPlan?: Array<{ size: number; bags: number }> | null }>
      allowReserved?: boolean
      packPlanMixed?: Array<{ templateId: string; parcels: number }> | null
    },
  ) {
    const { tenantId, userId } = await this.access(req, id)
    return this.handouts.addLines(tenantId, userId, id, body?.lines ?? [], {
      allowReserved: body?.allowReserved === true,
      packPlanMixed: body?.packPlanMixed,
    })
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission('warehouse.prep.pack', 'warehouse.prep.pick')
  @TenantRoles(...WMS_OPS)
  @Post(':id/prepack')
  async declare(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { templateId: string; parcels: number; clientMutationId?: string },
  ) {
    const { tenantId, userId, canManage } = await this.access(req, id)
    return this.handouts.declare(tenantId, userId, canManage, id, body)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Post(':id/return')
  async returnLines(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { lines: Parameters<WmsHandoutService['returnLines']>[3]['lines'] },
  ) {
    const { tenantId, userId, canManage } = await this.access(req, id)
    if (!canManage) throw new ForbiddenException(apiMessage('handout.notYours'))
    return this.handouts.returnLines(tenantId, userId, id, body)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Post(':id/finish')
  async finish(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: FinishInput) {
    const { tenantId, userId, canManage } = await this.access(req, id)
    if (!canManage) throw new ForbiddenException(apiMessage('handout.notYours'))
    return this.handouts.finish(tenantId, userId, id, body)
  }

  @SkipTenantCheck()
  @RequireAudience(TOKEN_AUDIENCE_APP)
  @UseGuards(TenantRoleGuard)
  @RequirePermission(MANAGE)
  @TenantRoles(...WMS_OPS)
  @Post(':id/close')
  async close(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: { note?: string | null }) {
    const { tenantId, userId, canManage } = await this.access(req, id)
    if (!canManage) throw new ForbiddenException(apiMessage('handout.notYours'))
    return this.handouts.close(tenantId, userId, id, body)
  }
}
