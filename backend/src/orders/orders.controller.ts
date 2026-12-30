import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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
import { MembershipRole, OrderStatus } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { apiMessage, localizeApiResponse, requestLocale } from '../common/api-text'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { PAGE_VIEW_READ_KEYS, RequirePermission } from '../common/decorators/require-permission.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { publicLifecycle } from '../apps/core/lifecycle'
import { PrismaService } from '../prisma/prisma.service'
import { assertExpectedStatus, parseExpectedStatus } from './expected-status'
import { OrderLookupService } from './order-lookup.service'
import { OrdersEventsService } from './orders-events.service'
import { OrderUnblockService } from './order-unblock.service'
import { OrdersService } from './orders.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL_TENANT_ROLES = [
  MembershipRole.OWNER,
  MembershipRole.TENANT_ADMIN,
  MembershipRole.AGENT,
] as const

function parseStatus(raw?: string): OrderStatus | OrderStatus[] | 'returns' | undefined {
  if (!raw?.trim()) return undefined
  if (raw === 'returns') return 'returns'
  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const valid = parts.filter((p) => (Object.values(OrderStatus) as string[]).includes(p)) as OrderStatus[]
  if (!valid.length) return undefined
  return valid.length === 1 ? valid[0] : valid
}

@Controller('orders')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...ALL_TENANT_ROLES)
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly unblock: OrderUnblockService,
    private readonly ordersEvents: OrdersEventsService,
    private readonly lookupService: OrderLookupService,
    private readonly tenantContext: TenantContextService,
    private readonly prisma: PrismaService,
    private readonly stores: StoreAccessService,
  ) {}

  private storeScope(req: AuthedRequest, tenantId: string) {
    return this.stores.scopeForRequest(req.user, tenantId)
  }

  /** Store ids to filter a list on (403 when the requested store is outside the member's scope). */
  private async listStores(req: AuthedRequest, tenantId: string, requested?: string) {
    return this.stores.resolve(await this.storeScope(req, tenantId), requested)
  }

  private async assertOrdersStore(req: AuthedRequest, tenantId: string, ids: string[]) {
    await this.stores.assertOrders(await this.storeScope(req, tenantId), tenantId, ids)
  }

  private async assertOrderStore(req: AuthedRequest, tenantId: string, orderId: string) {
    await this.stores.assertOrder(await this.storeScope(req, tenantId), tenantId, orderId)
  }

  /**
   * SSE tenant-scoped — events: orders.created, orders.updated.
   * Le client rafraîchit la liste / compteurs ; poll 45s = fallback.
   */
@RequirePermission('orders.view', 'orders.view_assigned', 'returns.view', 'confirmation.view')
  @Get('stream')
  async stream(@Req() req: AuthedRequest, @Res() res: Response) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    res.status(200)
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('X-Accel-Buffering', 'no')
    if (typeof (res as Response & { flushHeaders?: () => void }).flushHeaders === 'function') {
      ;(res as Response & { flushHeaders: () => void }).flushHeaders()
    }
    res.write(`event: connected\ndata: ${JSON.stringify({ tenantId, at: new Date().toISOString() })}\n\n`)

    const unsub = this.ordersEvents.subscribe(tenantId, (payload) => {
      void (async () => {
        try {
          const scope = await this.storeScope(req, tenantId)
          if (!scope.all) {
            const ord = await this.prisma.order.findFirst({
              where: { id: payload.orderId, tenantId },
              select: { boutiqueId: true },
            })
            if (!ord || !this.stores.allows(scope, ord.boutiqueId)) return
          }
          res.write(`event: ${payload.type}\ndata: ${JSON.stringify(payload)}\n\n`)
        } catch {
          // Ignore closed socket / lookup race.
        }
      })()
    })
    const ping = setInterval(() => {
      res.write(`: ping ${Date.now()}\n\n`)
    }, 25_000)

    const cleanup = () => {
      clearInterval(ping)
      unsub()
    }
    req.on('close', cleanup)
    req.on('error', cleanup)
  }

@RequirePermission('orders.view', 'orders.view_assigned', 'returns.view')
  @Get()
  async list(
    @Req() req: AuthedRequest,
    @Query('status') status?: string,
    @Query('stockKind') stockKind?: string,
    @Query('released') released?: string,
    @Query('releaseBlocked') releaseBlocked?: string,
    @Query('scheduled') scheduled?: string,
    @Query('free') free?: string,
    @Query('connectionId') connectionId?: string,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('salesChannelId') salesChannelId?: string,
    @Query('source') source?: string,
    @Query('tag') tag?: string,
    @Query('q') q?: string,
    @Query('governorate') governorate?: string,
    @Query('city') city?: string,
    @Query('product') product?: string,
    @Query('productId') productId?: string,
    @Query('variantId') variantId?: string,
    @Query('lotId') lotId?: string,
    @Query('lotRef') lotRef?: string,
    @Query('leadImportBatchId') leadImportBatchId?: string,
    @Query('createdFrom') createdFrom?: string,
    @Query('createdTo') createdTo?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('sort') sort?: 'createdAt' | 'updatedAt' | 'total',
    @Query('sortDir') sortDir?: 'asc' | 'desc',
    @Query('stageId') stageId?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const stockKindNorm =
      stockKind === 'confirmed' || stockKind === 'uncalled' ? stockKind : undefined
    const releasedNorm = released === '0' || released === '1' ? released : undefined
    return this.orders.list({
      tenantId,
      actor: { userId: req.user.sub, role: req.user.membershipRole },
      status: parseStatus(status),
      stageId,
      stockKind: stockKindNorm,
      released: releasedNorm,
      releaseBlocked: releaseBlocked === '1' || releaseBlocked === 'true',
      scheduled: scheduled === '0' || scheduled === '1' ? scheduled : undefined,
      free: free === '1' ? '1' : undefined,
      connectionId,
      boutiqueIds: await this.listStores(req, tenantId, boutiqueId),
      salesChannelId,
      source,
      tag,
      q,
      governorate,
      city,
      product,
      productId,
      variantId,
      lotId,
      lotRef,
      leadImportBatchId,
      createdFrom,
      createdTo,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      sort,
      sortDir,
    })
  }

  /** Select-all : IDs de toutes les commandes matching les filtres (pas seulement la page). */
@RequirePermission('orders.view', 'orders.view_assigned', 'returns.view')
  @Get('ids')
  async listIds(
    @Req() req: AuthedRequest,
    @Query('status') status?: string,
    @Query('stockKind') stockKind?: string,
    @Query('released') released?: string,
    @Query('releaseBlocked') releaseBlocked?: string,
    @Query('scheduled') scheduled?: string,
    @Query('free') free?: string,
    @Query('connectionId') connectionId?: string,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('salesChannelId') salesChannelId?: string,
    @Query('source') source?: string,
    @Query('tag') tag?: string,
    @Query('q') q?: string,
    @Query('governorate') governorate?: string,
    @Query('city') city?: string,
    @Query('product') product?: string,
    @Query('leadImportBatchId') leadImportBatchId?: string,
    @Query('createdFrom') createdFrom?: string,
    @Query('createdTo') createdTo?: string,
    @Query('sort') sort?: 'createdAt' | 'updatedAt' | 'total',
    @Query('sortDir') sortDir?: 'asc' | 'desc',
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const stockKindNorm =
      stockKind === 'confirmed' || stockKind === 'uncalled' ? stockKind : undefined
    const releasedNorm = released === '0' || released === '1' ? released : undefined
    return this.orders.listIds({
      tenantId,
      actor: { userId: req.user.sub, role: req.user.membershipRole },
      status: parseStatus(status),
      stockKind: stockKindNorm,
      released: releasedNorm,
      releaseBlocked: releaseBlocked === '1' || releaseBlocked === 'true',
      scheduled: scheduled === '0' || scheduled === '1' ? scheduled : undefined,
      free: free === '1' ? '1' : undefined,
      tag,
      connectionId,
      boutiqueIds: await this.listStores(req, tenantId, boutiqueId),
      salesChannelId,
      source,
      q,
      governorate,
      city,
      product,
      leadImportBatchId,
      createdFrom,
      createdTo,
      sort,
      sortDir,
    })
  }

@RequirePermission('orders.view', 'orders.view_assigned', 'returns.view')
  @Get('counts')
  async counts(
    @Req() req: AuthedRequest,
    @Query('connectionId') connectionId?: string,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('salesChannelId') salesChannelId?: string,
    @Query('source') source?: string,
    @Query('tag') tag?: string,
    @Query('q') q?: string,
    @Query('governorate') governorate?: string,
    @Query('city') city?: string,
    @Query('product') product?: string,
    @Query('leadImportBatchId') leadImportBatchId?: string,
    @Query('createdFrom') createdFrom?: string,
    @Query('createdTo') createdTo?: string,
    @Query('free') free?: string,
    /** Terminal statuses (comma list) counted over the whole history — the terminal tab being opened. */
    @Query('exact') exact?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.orders.counts({
      tenantId,
      actor: { userId: req.user.sub, role: req.user.membershipRole },
      connectionId,
      boutiqueIds: await this.listStores(req, tenantId, boutiqueId),
      salesChannelId,
      source,
      tag,
      q,
      governorate,
      city,
      product,
      leadImportBatchId,
      createdFrom,
      createdTo,
      free: free === '1' ? '1' : undefined,
      exactStatuses: exact ? exact.split(',').map((x) => x.trim()).filter(Boolean) : undefined,
    })
  }

  /** Codes stables du cycle de vie. Les libellés sont indicatifs ; l’UI traduit. */
@RequirePermission('orders.view', 'orders.view_assigned')
  @Get('lifecycle')
  lifecycle() {
    return publicLifecycle()
  }

@RequirePermission(...PAGE_VIEW_READ_KEYS)
  @Get('sources')
  async sources(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.orders.listSources(tenantId)
  }

  /**
   * Aggregated order counts for a customer phone (drawer Client card).
   * One query — not N+1 per status.
   */
  @RequirePermission('orders.view', 'orders.view_assigned', 'returns.view', 'confirmation.view', 'confirmation.view_assigned', 'confirmation.act')
  @Get('phone-stats')
  async phoneStats(@Req() req: AuthedRequest, @Query('phone') phone?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!phone?.trim()) throw new BadRequestException('phone requis')
    const boutiqueIds = await this.listStores(req, tenantId)
    return this.orders.phoneStats({ tenantId, phone: phone.trim(), boutiqueIds })
  }

  /**
   * Identification colis lecture seule (douchette globale).
   * Ne modifie rien — audit `order.lookup`. Autre tenant → non reconnu.
   */
@RequirePermission('orders.view', 'orders.view_assigned', 'confirmation.view', 'confirmation.view_assigned')
  @Get('lookup')
  async lookup(@Req() req: AuthedRequest, @Query('code') code?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!code?.trim()) {
      throw new BadRequestException('code requis')
    }
    const scope = await this.storeScope(req, tenantId)
    const allowedBoutiqueIds = scope.all ? undefined : scope.boutiqueIds
    const raw = await this.lookupService.lookup({
      tenantId,
      actorUserId: req.user.sub,
      actorEmail: req.user.email,
      code,
      path: '/orders/lookup',
      allowedBoutiqueIds,
    })
    if (raw.kind === 'found') {
      const orderId = String((raw.order as { id?: string }).id ?? '')
      if (orderId) await this.stores.assertOrder(scope, tenantId, orderId)
    }
    const res = localizeApiResponse(raw, requestLocale(req))
    if (res.kind === 'found') res.message = res.guidance.title
    return res
  }

@RequirePermission('orders.view', 'orders.view_assigned', 'returns.view')
  @Get(':id/timeline')
  async getTimeline(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('cursor') cursor?: string,
    @Query('take') take?: string,
    @Query('filter') filter?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    const allowed = new Set(['all', 'status', 'call', 'shipping', 'stock', 'note'])
    const f = filter && allowed.has(filter) ? (filter as 'all' | 'status' | 'call' | 'shipping' | 'stock' | 'note') : 'all'
    const n = take != null ? Number(take) : 30
    return this.orders.getTimeline(tenantId, id, {
      cursor: cursor || null,
      take: Number.isFinite(n) ? n : 30,
      filter: f,
    })
  }

@RequirePermission('orders.edit', 'orders.view', 'orders.view_assigned', 'returns.manage')
  @Post(':id/timeline/notes')
  async postTimelineNote(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { body?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    return this.orders.addTimelineNote({
      tenantId,
      orderId: id,
      body: body?.body ?? '',
      actorUserId: req.user.sub,
      actorName: req.user.email ?? null,
      actorRole: req.user.membershipRole ?? null,
      ip: req.ip,
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
    })
  }

@RequirePermission('orders.view', 'orders.view_assigned', 'returns.view')
  @Get(':id')
  async getOne(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    return this.orders.getById(tenantId, id)
  }

@RequirePermission('orders.edit', 'returns.manage')
  @Patch(':id/status')
  async patchStatus(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      status: OrderStatus
      reason?: string
      codAmount?: number
      codReference?: string
      source?: 'table' | 'drawer' | 'bulk'
      /** ISO datetime when status is POSTPONED (Reporter). */
      callbackAt?: string | null
      returnDecisions?: Array<{
        lineIndex?: number
        variantId?: string
        mode: 'RETURN_IN' | 'DAMAGED'
        packMode?: 'whole' | 'partial'
        selectedComponents?: Array<{ variantId: string; qty: number }>
      }>
      /** Status the user saw: 409 STATUS_CHANGED if the order moved since. */
      expectedStatus?: OrderStatus
      paymentMethod?: string
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.status) throw new BadRequestException('status requis')
    await this.assertOrderStore(req, tenantId, id)
    await assertExpectedStatus(this.prisma, tenantId, id, parseExpectedStatus(body.expectedStatus))
    return this.orders.updateStatus({
      tenantId,
      id,
      toStatus: body.status,
      actorUserId: req.user.sub,
      actorRole: req.user.membershipRole as MembershipRole | undefined,
      codAmount: body.codAmount,
      codReference: body.codReference,
      reason: body.reason,
      source: body.source ?? 'table',
      returnDecisions: body.returnDecisions,
      callbackAt: body.callbackAt,
      paymentMethod: body.paymentMethod,
    })
  }

  /** Bulk status change (no per-order prompt): one request, one list refresh client-side. */
@RequirePermission('orders.edit', 'returns.manage')
  @Post('bulk-status')
  async bulkStatus(
    @Req() req: AuthedRequest,
    @Body() body: { ids: string[]; status: OrderStatus; reason?: string; callbackAt?: string | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (!body?.status) throw new BadRequestException(apiMessage('common.required', { field: 'status' }))
    if (!Array.isArray(body.ids)) throw new BadRequestException(apiMessage('common.required', { field: 'ids' }))
    if (body.status === OrderStatus.PAID || body.status === OrderStatus.RETURNED) {
      throw new BadRequestException(apiMessage('common.invalid', { field: 'status' }))
    }
    await this.assertOrdersStore(req, tenantId, body.ids)
    return this.orders.bulkUpdateStatus({
      tenantId,
      ids: body.ids,
      toStatus: body.status,
      actorUserId: req.user.sub,
      actorRole: req.user.membershipRole as MembershipRole | undefined,
      reason: body.reason,
      callbackAt: body.callbackAt,
    })
  }

  /** Remarque livreur / note interne / ouverture colis. */
@RequirePermission('orders.edit', 'orders.view', 'orders.view_assigned', 'confirmation.act')
  @Patch(':id/label')
  async patchLabel(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      deliveryNote?: string | null
      internalNote?: string | null
      packageOpen?: boolean | null
      shippingNotes?: string | null
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    return this.orders.patchLabelFields(tenantId, id, body ?? {}, req.user.sub)
  }

  /** Delivery address (gouvernorat, délégation, street) before the parcel leaves. */
@RequirePermission('orders.edit')
  @Patch(':id/address')
  async patchAddress(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      shippingAddress?: string
      shippingGov?: string
      shippingCity?: string
      shippingLocality?: string | null
      shippingLandmark?: string | null
      shippingZip?: string | null
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    const pick = (v: unknown) => (typeof v === 'string' ? v.slice(0, 500) : undefined)
    const pickNullable = (v: unknown) => (v === null ? null : pick(v))
    return this.orders.patchAddress(
      tenantId,
      id,
      {
        shippingAddress: pick(body?.shippingAddress),
        shippingGov: pick(body?.shippingGov),
        shippingCity: pick(body?.shippingCity),
        shippingLocality: pickNullable(body?.shippingLocality),
        shippingLandmark: pickNullable(body?.shippingLandmark),
        shippingZip: pickNullable(body?.shippingZip),
      },
      req.user.sub,
    )
  }

  private assertUnblockActor(req: AuthedRequest) {
    if (req.user.membershipRole === MembershipRole.AGENT) {
      throw new ForbiddenException(apiMessage('orders.unblock.agentForbidden'))
    }
  }

  /** Re-run Bloquées checks. Clears the order when no reason remains. */
  @RequirePermission('warehouse.ready.view', 'warehouse.ready.plan', 'warehouse.ready.close', 'warehouse.ready.undo', 'inventory.adjust', 'shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print', 'orders.unblock')
  @Post(':id/unblock')
  async recheckUnblock(@Req() req: AuthedRequest, @Param('id') id: string) {
    this.assertUnblockActor(req)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    return this.unblock.recheck(tenantId, id, req.user.sub)
  }

  @RequirePermission('warehouse.ready.view', 'warehouse.ready.plan', 'warehouse.ready.close', 'warehouse.ready.undo')
  @Post(':id/unblock/link-template')
  async linkPackTemplate(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { templateId?: string },
  ) {
    this.assertUnblockActor(req)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    if (!body?.templateId?.trim()) throw new BadRequestException(apiMessage('orders.unblock.templateRequired'))
    return this.unblock.linkTemplate(tenantId, id, body.templateId.trim(), req.user.sub)
  }

  @RequirePermission('warehouse.ready.view', 'warehouse.ready.plan', 'warehouse.ready.close', 'warehouse.ready.undo')
  @Post(':id/unblock/create-template')
  async createPackTemplate(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { name?: string | null; lines?: Array<{ variantId: string; qty: number }> },
  ) {
    this.assertUnblockActor(req)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    return this.unblock.createTemplate(
      tenantId,
      id,
      { name: body?.name, lines: Array.isArray(body?.lines) ? body.lines : [] },
      req.user.sub,
    )
  }

  @RequirePermission('warehouse.ready.view', 'warehouse.ready.plan', 'warehouse.ready.close', 'warehouse.ready.undo', 'inventory.adjust')
  @Post(':id/unblock/shelf')
  async shelfRelease(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { reason?: string },
  ) {
    this.assertUnblockActor(req)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    return this.unblock.shelfRelease(tenantId, id, body?.reason ?? '', req.user.sub)
  }

  @RequirePermission('shipping.retry_cancel', 'orders.change_carrier')
  @Post(':id/unblock/retry-carrier')
  async retryCarrier(@Req() req: AuthedRequest, @Param('id') id: string) {
    this.assertUnblockActor(req)
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    return this.unblock.retryCarrier(tenantId, id, req.user.sub)
  }

  /** Customer delivery fee from the order page. Any member who can open the order. */
@RequirePermission('orders.edit_delivery_fee', 'orders.view', 'orders.view_assigned', 'confirmation.act')
  @Patch(':id/shipping-fee')
  async patchShippingFee(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { shippingFee?: number; shippingFeeWaiveReason?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    if (body?.shippingFee != null && !Number.isFinite(Number(body.shippingFee))) {
      throw new BadRequestException(apiMessage('common.invalid', { field: 'shippingFee' }))
    }
    if (body?.shippingFee == null && !body?.shippingFeeWaiveReason) {
      throw new BadRequestException(apiMessage('common.invalid', { field: 'shippingFee' }))
    }
    return this.orders.patchShippingFee(
      tenantId,
      id,
      body.shippingFee == null ? undefined : Number(body.shippingFee),
      req.user.sub,
      req.user.membershipRole ?? null,
      body.shippingFeeWaiveReason,
    )
  }

  /** Mise à jour manuelle transporteur / tracking (pré-intégration carrier). */
@RequirePermission('orders.change_carrier', 'shipping.scan', 'shipping.transmit', 'shipping.handover', 'shipping.print')
  @Patch(':id/carrier')
  async patchCarrier(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      carrier?: string | null
      trackingNumber?: string | null
      carrierStatusRaw?: string | null
      deliveryAttempts?: number
      applyStatusFromRaw?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    return this.orders.patchCarrier(tenantId, id, body ?? {}, req.user.sub)
  }

@RequirePermission('orders.create')
  @Post()
  async create(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      customerName: string
      customerPhone: string
      customerPhone2?: string
      customerEmail?: string
      shippingCity?: string
      shippingAddress?: string
      shippingGov?: string
      shippingLocality?: string
      shippingLandmark?: string
      shippingZip?: string
      shippingNotes?: string
      deliveryNote?: string
      currency?: string
      total?: number
      computeTotal?: boolean
      shippingFee?: number
      isCod?: boolean
      paymentMethod?: string
      salesChannelId?: string
      boutiqueId?: string
      isFree?: boolean
      freeReason?: string
      freeReasonNote?: string
      customerShippingWaived?: boolean
      skipConfirmation?: boolean
      lines: Array<{
        title: string
        quantity: number
        unitPrice: number
        discountPct?: number
        variantTitle?: string
        variantId?: string
      }>
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scope = await this.storeScope(req, tenantId)
    let boutiqueId = body.boutiqueId?.trim() || undefined
    if (!scope.all) {
      if (body.salesChannelId) {
        const channel = await this.prisma.salesChannel.findFirst({
          where: { id: body.salesChannelId, tenantId },
          select: { boutiqueId: true },
        })
        this.stores.assert(scope, channel?.boutiqueId)
      } else {
        // Restricted member: the order must land in an allowed store (the only one, or the chosen one).
        boutiqueId = boutiqueId ?? (scope.boutiqueIds.length === 1 ? scope.boutiqueIds[0] : undefined)
        this.stores.assert(scope, boutiqueId)
      }
    }
    const created = await this.orders.createManual(tenantId, req.user.sub, {
      ...body,
      boutiqueId,
      actorRole: req.user.membershipRole as MembershipRole | undefined,
    })
    this.ordersEvents.notifyCreated(tenantId, created.id, { status: created.status, isCod: true })
    return created
  }

@RequirePermission('orders.delete')
  @Delete(':id')
  async remove(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('expectedStatus') expectedStatus?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.assertOrderStore(req, tenantId, id)
    await assertExpectedStatus(this.prisma, tenantId, id, parseExpectedStatus(expectedStatus))
    const result = await this.orders.delete(tenantId, id, req.user.membershipRole as MembershipRole | undefined)
    this.ordersEvents.notifyDeleted(tenantId, id)
    return result
  }
}
