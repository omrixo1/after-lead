import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Optional,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { apiMessage } from '../common/api-text'
import { assertLegacyManifestEditingOn } from '../common/feature-flags'
import { MembershipRole, OrderStatus } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { PAGE_VIEW_READ_KEYS, RequirePermission } from '../common/decorators/require-permission.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { CarrierAccountsService } from './carrier-accounts.service'
import { CarrierAssignmentService } from './carrier-assignment.service'
import { HtmlPdfService } from './html-pdf.service'
import { ManifestShippingService } from './manifest-shipping.service'
import { OrderCarrierService } from './order-carrier.service'
import { ScanDispatchService } from './scan-dispatch.service'
import { ExpeditionJobsService } from './expedition-jobs.service'
import { LotHandoverService } from './lot-handover.service'
import { ShipmentLotsService } from './shipment-lots.service'
import { ShipmentPrepareQueueService } from './shipment-prepare-queue.service'
import { ScheduledDeliveryService } from './scheduled-delivery.service'
import { ShipmentService } from './shipment.service'
import { ShippingCostService } from './shipping-cost.service'
import { ShippingSettingsService } from './shipping-settings.service'
import { ShippingTariffService } from './shipping-tariff.service'
import { ShipmentLotStatus } from '@prisma/client'
import {
  assertExpectedStatus,
  parseExpectedStatus,
  parseExpectedStatusMap,
  partitionByExpectedStatus,
  statusChangedConflict,
  type SkippedOrder,
} from '../orders/expected-status'
import { assertCanChangeCarrier } from '../orders/order-edit-access'
import { PrismaService } from '../prisma/prisma.service'
import { IntigoService } from './intigo/intigo.service'
import { IntigoCreateQueueService } from './intigo-create-queue.service'
import { isApiCarrierKey } from './carrier-tracking'

type AuthedRequest = Request & { user: JwtPayloadUser }

/** Raw-PDF responses carry the skipped orders here (JSON, URI-encoded, first 50). */
const SKIPPED_HEADER = 'X-Skipped-Orders'

function setSkippedHeader(res: Response, skipped: SkippedOrder[]) {
  if (!skipped.length) return
  res.setHeader(
    SKIPPED_HEADER,
    encodeURIComponent(
      JSON.stringify({
        total: skipped.length,
        items: skipped.slice(0, 50),
      }),
    ),
  )
}

const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const
const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const

@Controller('shipping')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...ALL)
export class ShippingController {
  private readonly defaultFeeCache = new Map<
    string,
    { at: number; value: { fee: number; source: 'store' | 'livreur' | 'workspace'; livreur: string | null } }
  >()
  private static readonly DEFAULT_FEE_TTL_MS = 5 * 60_000

  constructor(
    private readonly settings: ShippingSettingsService,
    private readonly accounts: CarrierAccountsService,
    private readonly assignment: CarrierAssignmentService,
    private readonly shipments: ShipmentService,
    private readonly prepareQueue: ShipmentPrepareQueueService,
    private readonly manifests: ManifestShippingService,
    private readonly lots: ShipmentLotsService,
    private readonly lotHandover: LotHandoverService,
    private readonly expeditionJobs: ExpeditionJobsService,
    private readonly tariffs: ShippingTariffService,
    private readonly costs: ShippingCostService,
    private readonly htmlPdf: HtmlPdfService,
    private readonly tenantContext: TenantContextService,
    private readonly prisma: PrismaService,
    private readonly stores: StoreAccessService,
    private readonly scanDispatch: ScanDispatchService,
    private readonly orderCarriers: OrderCarrierService,
    private readonly scheduled: ScheduledDeliveryService,
    @Optional() private readonly intigo?: IntigoService,
    @Optional() private readonly intigoCreate?: IntigoCreateQueueService,
  ) {}

  /** Sales surfaces (order list / confirmation): Membership Accès boutiques applies. */
  private async storeIds(req: AuthedRequest, tenantId: string, requested?: string) {
    return this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId), requested)
  }

  /** Warehouse / Expédition floors: optional Boutique chip only — never Membership-restricted. */
  private opsStoreIds(requested?: string) {
    return this.stores.resolveOpsFilter(requested)
  }

  private async assertOrdersStore(req: AuthedRequest, tenantId: string, ids: string[]) {
    await this.stores.assertOrders(await this.stores.scopeForRequest(req.user, tenantId), tenantId, ids)
  }

  /** Orders still in the status the user saw; the others come back as `skipped`. */
  private async guardIds(tenantId: string, ids: string[], expectedStatus: unknown) {
    return partitionByExpectedStatus(this.prisma, tenantId, ids, parseExpectedStatusMap(expectedStatus))
  }

  @RequirePermission(...PAGE_VIEW_READ_KEYS, 'settings.shipping')
  @Get('settings')
  async getSettings(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.settings.getSettings(tenantId)
  }

  @RequirePermission('settings.shipping')
  @Patch('settings')
  @TenantRoles(...ALL)
  async patchSettings(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.settings.patchSettings(tenantId, body as never, req.user.membershipRole!)
  }

  /** « Livrer plus tard »: change the delivery day of a held order (null = deliver as soon as possible). Logged. */
  @RequirePermission('orders.edit', 'confirmation.act')
  @Patch('orders/:id/delivery-date')
  async patchDeliveryDate(
    @Req() req: AuthedRequest,
    @Param('id') orderId: string,
    @Body() body: { date?: unknown; recallBeforeShip?: unknown },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrdersStore(req, tenantId, [orderId])
    if (body.date !== null && typeof body.date !== 'string') {
      throw new BadRequestException(apiMessage('scheduledDelivery.invalid'))
    }
    return this.scheduled.changeDate(
      tenantId,
      orderId,
      {
        date: body.date,
        ...(typeof body.recallBeforeShip === 'boolean' ? { recallBeforeShip: body.recallBeforeShip } : {}),
      },
      { userId: req.user.sub },
    )
  }

  @RequirePermission(...PAGE_VIEW_READ_KEYS, 'settings.shipping')
  @Get('adapters')
  listAdapters() {
    return { adapters: this.accounts.listAdapters() }
  }

  @RequirePermission(...PAGE_VIEW_READ_KEYS, 'settings.shipping')
  @Get('accounts')
  async listAccounts(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    // Heal default + in-house and list in one pass (no triple CarrierAccount fetch).
    return { items: await this.accounts.listEnsured(tenantId) }
  }

  @RequirePermission('settings.shipping')
  @Post('accounts')
  @TenantRoles(...ALL)
  async createAccount(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.accounts.create(tenantId, req.user.membershipRole!, {
      carrierKey: String(body.carrierKey ?? 'internal'),
      name: String(body.name ?? ''),
      credentials: (body.credentials as Record<string, unknown>) ?? undefined,
      warehouseId: (body.warehouseId as string | null) ?? null,
      isDefault: Boolean(body.isDefault),
    })
  }

  @RequirePermission('settings.shipping')
  @Patch('accounts/:id')
  @TenantRoles(...ALL)
  async updateAccount(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.accounts.update(tenantId, id, req.user.membershipRole!, body as never)
  }

  /** « Tester la connexion » — persists credentialsStatus (ok / refused). */
  @RequirePermission('settings.shipping')
  @Post('accounts/:id/test-connection')
  @TenantRoles(...MANAGERS)
  async testAccountConnection(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const account = await this.prisma.carrierAccount.findFirst({
      where: { id, tenantId },
      select: { id: true, carrierKey: true, name: true },
    })
    if (!account) throw new NotFoundException(apiMessage('shipping.accountNotFound'))
    if (!isApiCarrierKey(account.carrierKey)) {
      return { ok: true as const, credentialsStatus: 'ok' as const, skipped: true as const }
    }
    if (account.carrierKey === 'intigo') {
      if (!this.intigo) throw new BadRequestException(apiMessage('shipping.intigoUnavailable'))
      return this.intigo.testAccountKey(tenantId, id)
    }
    // Other API carriers: no live probe yet — leave as untested.
    return { ok: false as const, credentialsStatus: 'untested' as const }
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('ensure-internal')
  @TenantRoles(...MANAGERS)
  async ensureInternal(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const acc = await this.accounts.ensureInternal(tenantId, { actorUserId: req.user.sub })
    return { id: acc.id, carrierKey: acc.carrierKey, name: acc.name }
  }

  @RequirePermission('settings.shipping')
  @Post('accounts/:id/activate')
  @TenantRoles(...MANAGERS)
  async activateAccount(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.accounts.activate(tenantId, id, req.user.membershipRole!, req.user.sub)
  }

  @RequirePermission('shipping.view', 'settings.shipping')
  @Get('accounts/:id/deactivate-preview')
  @TenantRoles(...MANAGERS)
  async deactivatePreview(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.orderCarriers.deactivatePreview(tenantId, id)
  }

  @RequirePermission('settings.shipping')
  @Post('accounts/:id/deactivate')
  @TenantRoles(...MANAGERS)
  async deactivateAccount(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { replacementAccountId?: string | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.orderCarriers.deactivate(tenantId, id, req.user.membershipRole!, req.user.sub, body ?? {})
  }

  @RequirePermission('shipping.view', 'settings.shipping')
  @Get('assignment-rules')
  async listAssignmentRules(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return { items: await this.assignment.list(tenantId) }
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('assignment-rules')
  @TenantRoles(...MANAGERS)
  async createAssignmentRule(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.assignment.create(tenantId, req.user.membershipRole!, {
      priority: body.priority != null ? Number(body.priority) : undefined,
      active: body.active !== undefined ? Boolean(body.active) : undefined,
      governorate: (body.governorate as string | null) ?? null,
      delegation: (body.delegation as string | null) ?? null,
      warehouseId: (body.warehouseId as string | null) ?? null,
      boutiqueId: (body.boutiqueId as string | null) ?? null,
      carrierAccountId: (body.carrierAccountId as string | null) ?? null,
      targetNone: Boolean(body.targetNone),
    })
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Put('assignment-rules/reorder')
  @TenantRoles(...MANAGERS)
  async reorderAssignmentRules(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.ids) ? body.ids.map((x) => String(x)) : []
    return { items: await this.assignment.reorder(tenantId, req.user.membershipRole!, ids) }
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Patch('assignment-rules/:id')
  @TenantRoles(...MANAGERS)
  async updateAssignmentRule(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.assignment.update(tenantId, id, req.user.membershipRole!, {
      priority: body.priority != null ? Number(body.priority) : undefined,
      active: body.active !== undefined ? Boolean(body.active) : undefined,
      governorate: body.governorate !== undefined ? ((body.governorate as string | null) ?? null) : undefined,
      delegation: body.delegation !== undefined ? ((body.delegation as string | null) ?? null) : undefined,
      warehouseId: body.warehouseId !== undefined ? ((body.warehouseId as string | null) ?? null) : undefined,
      boutiqueId: body.boutiqueId !== undefined ? ((body.boutiqueId as string | null) ?? null) : undefined,
      carrierAccountId:
        body.carrierAccountId !== undefined ? ((body.carrierAccountId as string | null) ?? null) : undefined,
      targetNone: body.targetNone !== undefined ? Boolean(body.targetNone) : undefined,
    })
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Delete('assignment-rules/:id')
  @TenantRoles(...MANAGERS)
  @HttpCode(200)
  async deleteAssignmentRule(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.assignment.remove(tenantId, id, req.user.membershipRole!)
  }

  /** Grille tarifaire d’un compte transporteur / fulfillment / interne. */
  @RequirePermission('shipping.view', 'settings.shipping')
  @Get('tariffs')
  async getTariff(
    @Req() req: AuthedRequest,
    @Query('carrierAccountId') carrierAccountId?: string,
    @Query('fulfillmentAccountId') fulfillmentAccountId?: string,
    @Query('scopeKey') scopeKey?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scope = carrierAccountId
      ? { carrierAccountId }
      : fulfillmentAccountId
        ? { fulfillmentAccountId }
        : { scopeKey: scopeKey?.trim() || 'internal' }
    return this.tariffs.getOrCreateView(tenantId, scope)
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('tariffs')
  @TenantRoles(...MANAGERS)
  async publishTariff(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      carrierAccountId?: string | null
      fulfillmentAccountId?: string | null
      scopeKey?: string | null
      validFrom?: string
      baseDeliveryFee: number
      returnFeeSameAsDelivery: boolean
      returnFee?: number | null
      relanceFreeCount: number
      relanceFee: number
      zones?: Array<{ governorate: string; delegation?: string | null; deliveryFee: number }>
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scope = body.carrierAccountId
      ? { carrierAccountId: body.carrierAccountId }
      : body.fulfillmentAccountId
        ? { fulfillmentAccountId: body.fulfillmentAccountId }
        : { scopeKey: body.scopeKey?.trim() || 'internal' }
    return this.tariffs.publishVersion(
      tenantId,
      scope,
      {
        validFrom: body.validFrom,
        baseDeliveryFee: Number(body.baseDeliveryFee),
        returnFeeSameAsDelivery: Boolean(body.returnFeeSameAsDelivery),
        returnFee: body.returnFee != null ? Number(body.returnFee) : null,
        relanceFreeCount: Number(body.relanceFreeCount ?? 2),
        relanceFee: Number(body.relanceFee ?? 0),
        zones: body.zones,
      },
      req.user.membershipRole!,
    )
  }

  /**
   * Delivery fee to prefill on a manual order: the store's own fee if set, else the tariff of the livreur the order
   * would go to (for its gouvernorat / délégation), else the workspace default.
   */
  @RequirePermission(...PAGE_VIEW_READ_KEYS, 'settings.shipping')
  @Get('tariffs/default-fee')
  async defaultManualFee(
    @Req() req: AuthedRequest,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('governorate') governorate?: string,
    @Query('delegation') delegation?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const gov = governorate?.trim() || null
    const deleg = delegation?.trim() || null
    const cacheKey = `${tenantId}|${boutiqueId ?? ''}|${gov ?? ''}|${deleg ?? ''}`
    const hit = this.defaultFeeCache.get(cacheKey)
    if (hit && Date.now() - hit.at < ShippingController.DEFAULT_FEE_TTL_MS) return hit.value

    const value = await this.resolveDefaultManualFee(tenantId, boutiqueId, gov, deleg)
    this.defaultFeeCache.set(cacheKey, { at: Date.now(), value })
    return value
  }

  private async resolveDefaultManualFee(
    tenantId: string,
    boutiqueId: string | undefined,
    gov: string | null,
    deleg: string | null,
  ) {
    const store = boutiqueId
      ? await this.prisma.boutique.findFirst({
          where: { id: boutiqueId, tenantId },
          select: { shippingFeeOverride: true },
        })
      : null
    if (store?.shippingFeeOverride != null) {
      return { fee: Number(store.shippingFeeOverride), source: 'store' as const, livreur: null }
    }
    const account = await this.accounts.resolveForOrder(tenantId, null, null, {
      warehouseId: null,
      shippingGov: gov,
      shippingCity: deleg,
      boutiqueId: boutiqueId || null,
    })
    if (account) {
      const est = await this.tariffs.estimateForOrder(tenantId, { carrierAccountId: account.id }, gov, deleg)
      if (est) return { fee: est.deliveryFee, source: 'livreur' as const, livreur: account.name }
    }
    const workspace = await this.prisma.tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { manualOrderShippingFee: true },
    })
    const workspaceFee = Number(workspace?.manualOrderShippingFee ?? 0)
    if (Number.isFinite(workspaceFee) && workspaceFee >= 0 && workspace?.manualOrderShippingFee != null) {
      return { fee: workspaceFee, source: 'workspace' as const, livreur: null }
    }
    const internal = await this.tariffs.estimateForOrder(tenantId, { scopeKey: 'internal' }, gov, deleg)
    const fee = Number(internal?.deliveryFee)
    return {
      fee: Number.isFinite(fee) && fee >= 0 ? fee : 0,
      source: 'workspace' as const,
      livreur: null,
    }
  }

  /** Estimés par transporteur pour le gouvernorat d’une commande (helper préparation). */
  @RequirePermission('shipping.view', 'settings.shipping', 'orders.view')
  @Get('tariffs/estimates')
  async tariffEstimates(
    @Req() req: AuthedRequest,
    @Query('governorate') governorate?: string,
    @Query('delegation') delegation?: string,
    @Query('carrierAccountIds') carrierAccountIds?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = (carrierAccountIds ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const accounts =
      ids.length > 0
        ? ids
        : (await this.accounts.list(tenantId)).map((a) => a.id)
    return {
      items: await this.tariffs.estimatesForCarriers(
        tenantId,
        accounts,
        governorate ?? null,
        delegation ?? null,
      ),
    }
  }

  @RequirePermission('shipping.view', 'settings.shipping')
  @Get('costs/discrepancies')
  async costDiscrepancies(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const [items, suggestions] = await Promise.all([
      this.costs.listDiscrepancies(tenantId),
      this.costs.repeatedGapSuggestions(tenantId),
    ])
    return { items, suggestions }
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Patch('orders/:orderId/costs')
  @TenantRoles(...MANAGERS)
  async patchOrderCosts(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body()
    body: {
      deliveryFee?: number | null
      returnFee?: number | null
      relanceFees?: number | null
      otherFees?: number | null
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.costs.manualOverride(
      tenantId,
      orderId,
      req.user.membershipRole!,
      { userId: req.user.sub, email: req.user.email },
      body,
    )
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Post('sync')
  async sync(
    @Req() req: AuthedRequest,
    @Body() body: { orderIds: string[]; carrierAccountId?: string },
  ) {
    if (body.carrierAccountId) assertCanChangeCarrier(req.user.membershipRole)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? body.orderIds.filter(Boolean) : []
    return this.shipments.syncBulk(tenantId, ids, {
      carrierAccountId: body.carrierAccountId,
    })
  }

  /**
   * Prérequis globaux (entreprise / entrepôt / transporteur) avant un lot
   * « Envoyer en préparation » — à appeler avant de démarrer le batch.
   */
  @RequirePermission('shipping.view', 'orders.view', 'orders.view_assigned')
  @Get('prepare/prerequisites')
  async preparePrerequisites(
    @Req() req: AuthedRequest,
    @Query('warehouseId') warehouseId?: string,
    @Query('carrierAccountId') carrierAccountId?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.shipments.checkPreparePrerequisites(tenantId, {
      warehouseId: warehouseId?.trim() || null,
      carrierAccountId: carrierAccountId?.trim() || null,
    })
  }

  /**
   * Confirmées → enqueue prepare/transmission job (returns immediately).
   * Poll GET /shipping/prepare/jobs/:id for progress.
   */
  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Post('prepare')
  async prepare(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      orderIds: string[]
      carrierAccountId?: string
      warehouseId?: string | null
      expectedStatus?: Record<string, OrderStatus>
    },
  ) {
    if (body.carrierAccountId) assertCanChangeCarrier(req.user.membershipRole)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? body.orderIds.filter(Boolean) : []
    const { eligible, skipped } = await this.guardIds(tenantId, ids, body.expectedStatus)
    if (!eligible.length) {
      return {
        jobId: null,
        total: ids.length,
        status: 'COMPLETED' as const,
        ok: [] as const,
        failed: [] as const,
        done: ids.length,
        skipped,
      }
    }
    const job = await this.prepareQueue.enqueue({
      tenantId,
      orderIds: eligible,
      actorUserId: req.user.sub,
      source: 'manual',
      carrierAccountId: body.carrierAccountId,
      warehouseId: typeof body.warehouseId === 'string' && body.warehouseId ? body.warehouseId : null,
    })
    return { ...job, skipped }
  }

  @RequirePermission('shipping.view', 'orders.view', 'orders.view_assigned')
  @Get('prepare/jobs/:id')
  async prepareJob(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.prepareQueue.getJob(tenantId, id)
  }

  @RequirePermission('shipping.retry_cancel', 'orders.cancel')
  @Post('prepare/jobs/:id/cancel')
  async cancelPrepareJob(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.prepareQueue.cancel(tenantId, id)
  }

  @RequirePermission('shipping.retry_cancel', 'orders.edit')
  @Post('prepare/jobs/:id/retry-failed')
  async retryPrepareJob(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.prepareQueue.retryFailed(tenantId, id)
  }

  /** Read-only: real status of the orders of an interrupted prepare request. */
  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Post('prepare/status')
  async prepareStatus(@Req() req: AuthedRequest, @Body() body: { orderIds: string[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? body.orderIds.filter((id) => typeof id === 'string' && id) : []
    return this.shipments.prepareStatus(tenantId, ids)
  }

  /** PDF fusionné : liste de préparation puis étiquettes. */
  @RequirePermission('shipping.print', 'orders.edit')
  @Post('prepare/pdf')
  async preparePdf(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      orderIds: string[]
      includePickingList?: boolean
      includeLabels?: boolean
    },
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? body.orderIds.filter(Boolean) : []
    const result = await this.shipments.mergePreparePdf(tenantId, ids, {
      includePickingList: body.includePickingList,
      includeLabels: body.includeLabels,
    })
    if (!result.pdf) {
      return res.json({
        printedByCarrier: result.printedByCarrier,
        message: result.message ?? 'Étiquettes imprimées par le livreur',
      })
    }
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'inline; filename="preparation.pdf"')
    return res.send(result.pdf)
  }

  /** Vérifie un scan sans changer le statut. */
  @RequirePermission('shipping.scan', 'orders.edit')
  @Post('scan/verify')
  @HttpCode(200)
  async scanVerify(
    @Req() req: AuthedRequest,
    @Body() body: { raw: string; context?: 'pack' | 'manifest' | 'returns' },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.shipments.scanVerify(tenantId, body.raw ?? '', body.context ?? 'pack')
  }

  /** Station Retours : vérification du scan, ouverte à « Retours › Gérer ». */
  @RequirePermission('shipping.scan', 'orders.edit', 'returns.manage')
  @Post('scan/returns/verify')
  @HttpCode(200)
  async scanReturnsVerify(@Req() req: AuthedRequest, @Body() body: { raw: string }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.shipments.scanVerify(tenantId, body.raw ?? '', 'returns')
  }

  /** Station Retours : réception uniquement (aucune autre action batch). */
  @RequirePermission('shipping.scan', 'orders.edit', 'returns.manage')
  @Post('scan/returns/receive')
  async scanReturnsReceive(
    @Req() req: AuthedRequest,
    @Body() body: { orderIds: string[]; returnMode?: 'RETURN_IN' | 'DAMAGED' },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? [...new Set(body.orderIds.filter(Boolean))] : []
    return this.shipments.scanBatch(tenantId, {
      action: 'receive_return',
      orderIds: ids,
      actorUserId: req.user.sub,
      returnMode: body.returnMode === 'DAMAGED' ? 'DAMAGED' : 'RETURN_IN',
    })
  }

  /**
   * Actions batch sur lignes OK (idempotent, échecs partiels).
   * mark_ready | reprint | add_to_manifest | receive_return
   */
  @RequirePermission('shipping.scan', 'orders.edit')
  @Post('scan/batch')
  async scanBatch(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      action: 'mark_ready' | 'reprint' | 'add_to_manifest' | 'receive_return'
      orderIds: string[]
      manifestId?: string | null
      createManifest?: boolean
      returnMode?: 'RETURN_IN' | 'DAMAGED'
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? [...new Set(body.orderIds.filter(Boolean))] : []

    if (body.action === 'add_to_manifest') {
      assertLegacyManifestEditingOn()
      let manifestId = body.manifestId ?? null
      if (!manifestId || body.createManifest) {
        const created = await this.manifests.create(tenantId, {
          orderIds: [],
        })
        manifestId = created.id
      }
      const ok: Array<{ orderId: string; externalNumber?: string | null }> = []
      const failed: Array<{ orderId: string; reason: string; externalNumber?: string | null }> = []
      for (const orderId of ids) {
        try {
          await this.manifests.addOrder({
            tenantId,
            manifestId: manifestId!,
            orderId,
            scannedById: req.user.sub,
          })
          ok.push({ orderId })
        } catch (err) {
          failed.push({
            orderId,
            reason: err instanceof Error ? err.message : String(err),
          })
        }
      }
      return {
        action: body.action,
        ok,
        failed,
        total: ids.length,
        ignored: 0,
        manifestId,
      }
    }

    return this.shipments.scanBatch(tenantId, {
      action: body.action,
      orderIds: ids,
      actorUserId: req.user.sub,
      manifestId: body.manifestId,
      createManifest: body.createManifest,
      returnMode: body.returnMode,
    })
  }

  /** En préparation → Prêt à expédier (bulk / fallback hors scan). */
  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Post('mark-packed')
  async markPacked(
    @Req() req: AuthedRequest,
    @Body() body: { orderIds: string[]; expectedStatus?: Record<string, OrderStatus> },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? body.orderIds.filter(Boolean) : []
    const { eligible, skipped } = await this.guardIds(tenantId, ids, body.expectedStatus)
    const result = await this.shipments.markPacked(tenantId, eligible, req.user.sub)
    return { ...result, skipped }
  }

  @RequirePermission('shipping.retry_cancel', 'orders.cancel')
  @Post('cancel/:orderId')
  async cancel(
    @Req() req: AuthedRequest,
    @Param('orderId') orderId: string,
    @Body() body?: { expectedStatus?: OrderStatus },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await assertExpectedStatus(this.prisma, tenantId, orderId, parseExpectedStatus(body?.expectedStatus))
    return this.shipments.cancelShipment(tenantId, orderId, {
      actorUserId: req.user.sub,
      returnToConfirmed: true,
    })
  }

  /**
   * Which carrier this order will go to and whether it needs a délégation (read-only, nothing is persisted).
   * Used by the confirmation screen to block « Confirmer » while the délégation is missing.
   */
  @RequirePermission('confirmation.act', 'shipping.view', 'settings.shipping', 'orders.change_carrier')
  @Get('orders/:orderId/carrier-preview')
  async orderCarrierPreview(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrdersStore(req, tenantId, [orderId])
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        assignedCarrierAccountId: true,
        warehouseId: true,
        shippingGov: true,
        shippingCity: true,
        boutiqueId: true,
      },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    const ref = (await this.orderCarriers.resolveMany(tenantId, [order])).get(order.id) ?? null
    return { carrierId: ref?.id ?? null, carrierName: ref?.name ?? null, carrierKey: ref?.carrierKey ?? null, requireDelegation: ref ? ref.requireDelegation : false }
  }

  /**
   * « Changer de livreur » (one order or in bulk, any order that has not left yet). A printed label becomes
   * « à réimprimer »; orders being sent or already sent come back as `skipped`.
   */
  /** Count of orders still on « Mes propres livreurs » after Intigo was connected. Owner / admin. */
  @RequirePermission('shipping.view', 'orders.view', 'orders.view_assigned')
  @TenantRoles(...MANAGERS)
  @Get('orders/own-couriers-before-intigo')
  async ownCouriersBeforeIntigo(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.orderCarriers.ownCouriersBeforeIntigo(tenantId)
  }

  /** Bulk « Passer sur Intigo » for those orders. Owner / admin. */
  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @TenantRoles(...MANAGERS)
  @Post('orders/pass-to-intigo')
  async passOwnCouriersToIntigo(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.orderCarriers.passOwnCouriersToIntigo(tenantId, req.user.sub)
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.change_carrier')
  @Post('orders/carrier')
  async changeOrdersCarrier(
    @Req() req: AuthedRequest,
    @Body() body: { orderIds: string[]; carrierAccountId: string },
  ) {
    assertCanChangeCarrier(req.user.membershipRole)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? [...new Set(body.orderIds.filter(Boolean))] : []
    if (!ids.length || !body.carrierAccountId) {
      throw new BadRequestException(apiMessage('common.requiredFields', { fields: 'orderIds, carrierAccountId' }))
    }
    // Expédition is company-wide: Membership Accès boutiques does not block carrier changes.
    const result = await this.orderCarriers.change(tenantId, req.user.sub, ids, body.carrierAccountId)
    if (result.changed.length) void this.intigoCreate?.enqueueIfReady(tenantId, result.changed)
    return result
  }

  /** Retry Intigo parcel create after a stored error. Print still waits for the NID. */
  @RequirePermission('shipping.retry_cancel', 'orders.create')
  @Post('orders/:orderId/intigo-retry')
  async retryIntigoCreate(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrdersStore(req, tenantId, [orderId])
    if (!this.intigoCreate) throw new BadRequestException(apiMessage('shipping.intigoUnavailable'))
    return this.intigoCreate.retry(tenantId, orderId)
  }

  /**
   * Données HTML étiquettes (auth) pour impression same-page.
   * Ou PDF carrier / download.
   */
  @RequirePermission('shipping.print', 'orders.create')
  @Post('print-jobs/labels')
  async createLabelsPrintJob(
    @Req() req: AuthedRequest,
    @Body() body: { orderIds: string[]; expectedStatus?: Record<string, OrderStatus> },
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? body.orderIds : []
    const { eligible, skipped } = await this.guardIds(tenantId, ids, body.expectedStatus)
    if (skipped.length && !eligible.length) throw statusChangedConflict(skipped)
    const result = await this.shipments.createLabelsPrintJob(tenantId, eligible)
    if (result.kind === 'labels') {
      return res.json({ kind: 'labels', count: result.count, data: result.data, skipped })
    }
    if (result.kind === 'carrier_pdf') {
      return res.json({
        kind: 'carrier_pdf',
        printedByCarrier: true,
        ...apiMessage('shipping.labelsPrintedByCarrier'),
        orderIds: result.orderIds,
        skipped,
      })
    }
    if (result.kind === 'carrier_html') {
      return res.json({ kind: 'carrier_html', html: result.html, count: result.count, skipped })
    }
    if (result.kind === 'carrier_zpl') {
      setSkippedHeader(res, skipped)
      res.setHeader('Content-Type', 'application/vnd.zebra.zpl')
      res.setHeader('Content-Disposition', 'attachment; filename="etiquettes.zpl"')
      res.setHeader('X-Label-Count', String(result.count))
      return res.send(result.zpl)
    }
    setSkippedHeader(res, skipped)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'attachment; filename="etiquettes.pdf"')
    return res.send(result.pdf)
  }

  /** Labels as a PDF built on the server (one label per page); opened in a new tab by the client. */
  @RequirePermission('shipping.print', 'orders.create')
  @Post('print-jobs/labels-pdf')
  async createLabelsPdf(
    @Req() req: AuthedRequest,
    @Body() body: { orderIds: string[]; expectedStatus?: Record<string, OrderStatus> },
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? body.orderIds : []
    const { eligible, skipped } = await this.guardIds(tenantId, ids, body.expectedStatus)
    if (skipped.length && !eligible.length) throw statusChangedConflict(skipped)
    const result = await this.shipments.printLabelsPdf(tenantId, eligible, req.user.sub)
    if (result.kind === 'carrier_pdf') {
      return res.json({
        kind: 'carrier_pdf',
        printedByCarrier: true,
        ...apiMessage('shipping.labelsPrintedByCarrier'),
        orderIds: result.orderIds,
        skipped,
      })
    }
    setSkippedHeader(res, skipped)
    res.setHeader('X-Label-Count', String(result.count))
    if (result.batchCount) res.setHeader('X-Label-Batch-Count', String(result.batchCount))
    if (result.kind === 'carrier_zpl') {
      res.setHeader('Content-Type', 'application/vnd.zebra.zpl')
      res.setHeader('Content-Disposition', 'attachment; filename="etiquettes.zpl"')
      return res.send(result.zpl)
    }
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'inline; filename="etiquettes.pdf"')
    return res.send(result.pdf)
  }

  @RequirePermission('shipping.print', 'orders.create')
  @Post('print-jobs/picking')
  async createPickingPrintJob(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      warehouseId?: string
      orderIds?: string[]
      statuses?: OrderStatus[]
      expectedStatus?: Record<string, OrderStatus>
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    let orderIds = body.orderIds
    let skipped: SkippedOrder[] = []
    if (Array.isArray(orderIds) && orderIds.length) {
      const guarded = await this.guardIds(tenantId, orderIds, body.expectedStatus)
      if (guarded.skipped.length && !guarded.eligible.length) throw statusChangedConflict(guarded.skipped)
      orderIds = guarded.eligible
      skipped = guarded.skipped
    }
    const result = await this.shipments.createPickingPrintJob(tenantId, {
      warehouseId: body.warehouseId,
      orderIds,
      statuses: body.statuses,
    })
    return { ...result, skipped }
  }

  /** Téléchargement PDF (pas d’impression iframe). */
  @RequirePermission('shipping.print', 'orders.edit')
  @Post('labels/print')
  async printLabels(
    @Req() req: AuthedRequest,
    @Body() body: { orderIds: string[]; expectedStatus?: Record<string, OrderStatus> },
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? body.orderIds : []
    const { eligible, skipped } = await this.guardIds(tenantId, ids, body.expectedStatus)
    if (skipped.length && !eligible.length) throw statusChangedConflict(skipped)
    const result = await this.shipments.printLabelsPdf(tenantId, eligible, req.user.sub)
    if (result.kind === 'carrier_pdf') {
      return res.json({
        printedByCarrier: true,
        ...apiMessage('shipping.labelsPrintedByCarrier'),
        orderIds: result.orderIds,
        skipped,
      })
    }
    setSkippedHeader(res, skipped)
    res.setHeader('X-Label-Count', String(result.count))
    if (result.batchCount) res.setHeader('X-Label-Batch-Count', String(result.batchCount))
    if (result.kind === 'carrier_zpl') {
      res.setHeader('Content-Type', 'application/vnd.zebra.zpl')
      res.setHeader('Content-Disposition', 'attachment; filename="etiquettes.zpl"')
      return res.send(result.zpl)
    }
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="etiquettes.pdf"',
    )
    return res.send(result.pdf)
  }

  @RequirePermission('shipping.print', 'orders.edit')
  @Post('labels/mark-printed')
  async markPrinted(@Req() req: AuthedRequest, @Body() body: { orderIds: string[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.shipments.markPrinted(tenantId, body.orderIds ?? [], req.user.sub)
  }

  /**
   * HTML → PDF (Playwright/Chromium) — même document que l’impression iframe.
   * Body: { html, filename?, pageSize?, marginMm?, orderIds? }
   * Si orderIds fourni → markPrinted après génération réussie.
   */
  @RequirePermission('shipping.print', 'orders.edit')
  @Post('print-jobs/html-pdf')
  async htmlToPdf(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      html?: string
      filename?: string
      pageSize?: string
      marginMm?: number
      orderIds?: string[]
    },
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const html = typeof body.html === 'string' ? body.html : ''
    if (!html.trim()) throw new BadRequestException(apiMessage('common.required', { field: 'html' }))
    const pdf = await this.htmlPdf.htmlToPdf(html, {
      pageSize: body.pageSize,
      marginMm: body.marginMm,
    })
    if (Array.isArray(body.orderIds) && body.orderIds.length) {
      const marked = await this.shipments.markPrinted(tenantId, body.orderIds, req.user.sub)
      // « Colis prêts »: the screen offers « Scanner les colis » for the batch that was just printed.
      if (marked.batch) res.setHeader('X-Label-Batch-Count', String(marked.batch.orderCount))
    }
    const filename = (body.filename || 'document.pdf').replace(/[^\w.\-]+/g, '_')
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    return res.send(pdf)
  }

  @RequirePermission('shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.edit')
  @Post('picking-list')
  async pickingList(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      warehouseId?: string
      orderIds?: string[]
      statuses?: OrderStatus[]
    },
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const pdf = await this.shipments.pickingListPdf(tenantId, {
      warehouseId: body.warehouseId,
      orderIds: body.orderIds,
      statuses: body.statuses,
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'inline; filename="liste-preparation.pdf"')
    return res.send(pdf)
  }

  @RequirePermission('shipping.view')
  @Get('manifests')
  async listManifests(@Req() req: AuthedRequest, @Query('boutiqueId') boutiqueId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return { items: await this.manifests.list(tenantId, { boutiqueIds: this.opsStoreIds(boutiqueId) }) }
  }

  @RequirePermission('shipping.view')
  @Get('manifests/unassigned-orders')
  async unmanifestedOrders(@Req() req: AuthedRequest, @Query('boutiqueId') boutiqueId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return {
      items: await this.manifests.listUnmanifested(tenantId, {
        boutiqueIds: this.opsStoreIds(boutiqueId),
      }),
    }
  }

  @RequirePermission('shipping.handover')
  @Post('manifests')
  async createManifest(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      warehouseId?: string
      carrierAccountId?: string
      orderIds?: string[]
      note?: string
      courierLabel?: string
      expectedStatus?: Record<string, OrderStatus>
    },
  ) {
    assertLegacyManifestEditingOn()
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const { expectedStatus, ...input } = body
    if (!Array.isArray(input.orderIds) || !input.orderIds.length) {
      return this.manifests.create(tenantId, input)
    }
    const { eligible, skipped } = await this.guardIds(tenantId, input.orderIds, expectedStatus)
    if (skipped.length && !eligible.length) throw statusChangedConflict(skipped)
    const manifest = await this.manifests.create(tenantId, { ...input, orderIds: eligible })
    return { ...manifest, skipped }
  }

  @RequirePermission('shipping.handover', 'shipping.transmit')
  @Patch('manifests/:id')
  async patchManifest(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { courierLabel?: string | null; note?: string | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.manifests.patch(tenantId, id, body)
  }

  @RequirePermission('shipping.view')
  @Get('manifests/:id')
  async getManifest(@Req() req: AuthedRequest, @Param('id') id: string, @Query('boutiqueId') boutiqueId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.manifests.get(tenantId, id, { boutiqueIds: this.opsStoreIds(boutiqueId) })
  }

  @RequirePermission('shipping.handover', 'shipping.transmit')
  @Post('manifests/:id/items')
  async addManifestItem(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { orderId?: string; lotId?: string },
  ) {
    assertLegacyManifestEditingOn()
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (body.lotId) {
      return this.manifests.addLot({
        tenantId,
        manifestId: id,
        lotId: body.lotId,
        scannedById: req.user.sub,
      })
    }
    if (!body.orderId) {
      throw new BadRequestException(apiMessage('common.requiredFields', { fields: 'orderId, lotId' }))
    }
    return this.manifests.addOrder({
      tenantId,
      manifestId: id,
      orderId: body.orderId,
      scannedById: req.user.sub,
    })
  }

  // ─── Lots (= manifests: one per livreur and per day, created by the sends) ──────────

  @RequirePermission('shipping.view')
  @Get('lots')
  async listLots(
    @Req() req: AuthedRequest,
    @Query('status') status?: string,
    @Query('carrierAccountId') carrierAccountId?: string,
    @Query('q') q?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return {
      items: await this.lots.list(tenantId, {
        status: status as ShipmentLotStatus | undefined,
        carrierAccountId: carrierAccountId === 'null' ? null : carrierAccountId || undefined,
        q,
      }),
    }
  }

  @RequirePermission('shipping.view', 'settings.shipping', 'orders.view')
  @Get('lots/:id')
  async getLot(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.lots.get(tenantId, id)
  }

  /** Paginated parcels of a lot (Expédition scale — never embed parcels in today()). */
  @RequirePermission('shipping.view', 'shipping.transmit', 'orders.view', 'orders.view_assigned')
  @Get('lots/:id/parcels')
  async lotParcels(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('take') take?: string,
    @Query('cursor') cursor?: string,
    @Query('q') q?: string,
    @Query('filter') filter?: string,
    @Query('governorate') governorate?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.lots.listParcels(tenantId, id, {
      take: take ? Number(take) : undefined,
      cursor: cursor || null,
      q,
      filter: filter || null,
      governorate: governorate || null,
    })
  }

  /** The lot's manifest (kept equal to its parcels): print it with the usual manifest print / PDF. */
  @RequirePermission('shipping.view')
  @Post('lots/:id/bordereau')
  async lotManifest(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.lotHandover.manifestOf(tenantId, id)
  }

  /**
   * « Remis au livreur » as one server job (optional contrôle-à-la-remise via scannedOrderIds).
   * Lots under 200 parcels run synchronously (FE toast). Bigger lots return `{ jobId }` for polling
   * unless `async=0` forces sync. `async=1` always returns a job id.
   */
  @RequirePermission('shipping.handover', 'shipping.transmit')
  @Post('lots/:id/hand-over')
  async handOverLot(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('async') asyncFlag?: string,
    @Body()
    body?: { scannedOrderIds?: string[]; detachMissing?: boolean },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const parcelCount = await this.prisma.order.count({
      where: { tenantId, lotId: id, cancelled: false },
    })
    const forceAsync = asyncFlag === '1' || asyncFlag === 'true'
    const forceSync = asyncFlag === '0' || asyncFlag === 'false'
    const asyncMode = forceAsync || (!forceSync && parcelCount >= 200)
    const job = await this.expeditionJobs.startHandover(tenantId, req.user.sub, id, {
      scannedOrderIds: Array.isArray(body?.scannedOrderIds) ? body!.scannedOrderIds : undefined,
      detachMissing: body?.detachMissing === true,
      asyncMode,
    })
    if (asyncMode) {
      return { jobId: job.id, status: job.status, kind: job.kind }
    }
    if (job.status === 'failed') {
      throw new BadRequestException(job.error || apiMessage('shipping.lotInvalidHandoverStatus'))
    }
    return {
      jobId: job.id,
      validated: job.failed.length === 0 && job.handedOver > 0,
      handedOver: job.handedOver,
      failed: job.failed,
      missing: job.missing,
    }
  }

  /** Poll Expédition scale jobs (handover / manifest PDF). */
  @RequirePermission('shipping.view', 'orders.view', 'orders.view_assigned')
  @Get('expedition-jobs/:jobId')
  async expeditionJob(@Req() req: AuthedRequest, @Param('jobId') jobId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.expeditionJobs.getJob(tenantId, jobId)
  }

  /** Enqueue async manifest PDF for a lot (page X/Y + COD subtotals in renderer). */
  @RequirePermission('shipping.view')
  @Post('lots/:id/manifest-pdf')
  async lotManifestPdfJob(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('async') asyncFlag?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const asyncMode = asyncFlag !== '0' && asyncFlag !== 'false'
    const job = await this.expeditionJobs.startManifestPdf(tenantId, req.user.sub, id, { asyncMode })
    return {
      jobId: job.id,
      status: job.status,
      kind: job.kind,
      downloadPath: job.downloadPath,
      error: job.error,
    }
  }

  @RequirePermission('shipping.view')
  @Get('expedition-jobs/:jobId/pdf')
  async expeditionJobPdf(@Req() req: AuthedRequest, @Param('jobId') jobId: string, @Res() res: Response) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const pdf = this.expeditionJobs.getPdfBuffer(tenantId, jobId)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="manifeste-${jobId}.pdf"`)
    return res.send(pdf)
  }

  /** Parcels missing at pickup leave the lot: they stay « Prêt à expédier » and join the next lot of their livreur. */
  @RequirePermission('shipping.handover', 'shipping.transmit')
  @Post('lots/:id/remove')
  async removeFromLot(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { orderIds: string[] },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.lotHandover.removeParcels(tenantId, req.user.sub, id, Array.isArray(body.orderIds) ? body.orderIds : [])
  }

  @RequirePermission('shipping.handover', 'shipping.transmit')
  @Post('lots/:id/verify-contents')
  async verifyLotContents(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      scannedOrderIds: string[]
      detachMissing?: boolean
      manifestId?: string | null
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.lots.verifyContents(
      tenantId,
      id,
      Array.isArray(body.scannedOrderIds) ? body.scannedOrderIds : [],
      {
        detachMissing: body.detachMissing === true,
        actorUserId: req.user.sub,
        manifestId: body.manifestId,
      },
    )
  }

  @RequirePermission('shipping.handover', 'shipping.transmit')
  @Post('manifests/:id/validate')
  async validateManifest(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.manifests.validatePickup(tenantId, id, req.user.sub)
  }

  /** Payload JSON pour impression HTML (iframe srcdoc) — pas de PDF. */
  @RequirePermission('shipping.view')
  @Get('manifests/:id/print-data')
  async manifestPrintData(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.manifests.printData(tenantId, id)
  }

  /** PDF uniquement pour téléchargement. */
  @RequirePermission('shipping.view')
  @Get('manifests/:id/pdf')
  async manifestPdf(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const pdf = await this.manifests.pdf(tenantId, id)
    // A manifest (scan → send) logs each print in the history of its orders.
    await this.scanDispatch.logManifestPrinted(tenantId, req.user.sub, id)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="manifeste-${id}.pdf"`)
    return res.send(pdf)
  }

  /** The manifests of a send (one per carrier) as one PDF, opened in a tab (inline). */
  @RequirePermission('shipping.view')
  @Get('manifests-pdf')
  async manifestsPdf(@Req() req: AuthedRequest, @Query('ids') ids: string, @Res() res: Response) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const list = (ids ?? '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20)
    if (!list.length) throw new BadRequestException(apiMessage('common.required', { field: 'ids' }))
    const pdf = await this.manifests.pdfMany(tenantId, list)
    for (const id of list) await this.scanDispatch.logManifestPrinted(tenantId, req.user.sub, id)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'inline; filename="manifeste.pdf"')
    return res.send(pdf)
  }

  /** Filtre chips Prêt à expédier. */
  @RequirePermission('shipping.view', 'orders.view')
  @Get('ready-filter')
  async readyFilter(
    @Req() req: AuthedRequest,
    @Query('chip') chip?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (chip !== 'unsynced' && chip !== 'synced' && chip !== 'printed') {
      return { orderIds: [] as string[] }
    }
    return { orderIds: await this.shipments.readyChipOrderIds(tenantId, chip) }
  }
}
