import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  GoneException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { SkipThrottle } from '@nestjs/throttler'
import { AgentPresenceStatus, MembershipRole } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { apiMessage } from '../common/api-text'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { PAGE_VIEW_READ_KEYS, RequirePermission } from '../common/decorators/require-permission.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { runWithPollingPrisma } from '../prisma/polling-prisma.context'
import { AgentScoreService } from './agent-score.service'
import { AssignmentService } from './assignment.service'
import { ConfirmationQueueEventsService } from './confirmation-queue-events.service'
import { ConfirmationService } from './confirmation.service'
import { ConfirmationSupervisorService } from './confirmation-supervisor.service'
import {
  CONFIRM_STATUS_TARGETS,
  PRESENCE_TOUCH_MS,
  type CallOutcome,
  type ConfirmStatusTarget,
  type ConfirmationPrefs,
  type PauseReason,
  type RecallPreset,
  type TenantConfirmationSettingsDto,
} from './confirmation.types'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const
const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const

@Controller('confirmation')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...ALL)
export class ConfirmationController {
  constructor(
    private readonly confirmation: ConfirmationService,
    private readonly supervisor: ConfirmationSupervisorService,
    private readonly queueEvents: ConfirmationQueueEventsService,
    private readonly tenantContext: TenantContextService,
    private readonly assignments: AssignmentService,
    private readonly agentScores: AgentScoreService,
    private readonly stores: StoreAccessService,
  ) {}

  /**
   * SSE tenant-scoped. Auth: Bearer (fetch) — le client appelle /next pour le lock.
   * Event: order.available
   */
  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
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

    const writeEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    }
    const unsub = this.queueEvents.subscribe(tenantId, (payload) => {
      writeEvent(payload.type, payload)
    })
    // An open queue stream is queue activity: keeps the agent counted as online.
    const touch = () => void this.confirmation.touchPresence(tenantId, req.user.sub).catch(() => undefined)
    touch()
    let lastTouch = Date.now()
    const ping = setInterval(() => {
      res.write(`: ping ${Date.now()}\n\n`)
      if (Date.now() - lastTouch >= PRESENCE_TOUCH_MS) {
        lastTouch = Date.now()
        touch()
      }
    }, 25_000)

    const cleanup = () => {
      clearInterval(ping)
      unsub()
    }
    req.on('close', cleanup)
    req.on('error', cleanup)
  }

  @RequirePermission('confirmation.supervise')
  @Get('supervisor/stream')
  @TenantRoles(...ALL)
  async supervisorStream(@Req() req: AuthedRequest, @Res() res: Response) {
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
    const board = await this.supervisor.board(tenantId)
    res.write(`event: board\ndata: ${JSON.stringify(board)}\n\n`)

    const writeEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    }
    const unsub = this.queueEvents.subscribeSupervisor(tenantId, (payload) => {
      writeEvent(payload.type, payload)
      void this.supervisor.board(tenantId).then((b) => writeEvent('board', b))
    })
    const ping = setInterval(() => {
      res.write(`: ping ${Date.now()}\n\n`)
    }, 20_000)
    const cleanup = () => {
      clearInterval(ping)
      unsub()
    }
    req.on('close', cleanup)
    req.on('error', cleanup)
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Get('session')
  async session(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.sessionState(tenantId, req.user.sub)
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Post('session/start')
  async start(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.startSession(tenantId, req.user.sub)
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Post('session/pause')
  async pause(
    @Req() req: AuthedRequest,
    @Body() body?: { pauseReason?: PauseReason | string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.pauseSession(tenantId, req.user.sub, body?.pauseReason)
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Post('session/resume')
  async resume(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.resumeSession(tenantId, req.user.sub)
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Post('session/end')
  async end(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.endSession(tenantId, req.user.sub)
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Post('presence')
  async presence(
    @Req() req: AuthedRequest,
    @Body() body: { status: 'ONLINE' | 'PAUSE' | 'OFFLINE'; pauseReason?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const status =
      body.status === 'PAUSE'
        ? AgentPresenceStatus.PAUSE
        : body.status === 'OFFLINE'
          ? AgentPresenceStatus.OFFLINE
          : AgentPresenceStatus.ONLINE
    return this.confirmation.setPresenceStatus(
      tenantId,
      req.user.sub,
      status,
      body.pauseReason,
    )
  }

  @RequirePermission('confirmation.view', 'confirmation.act')
  @Post('release-locks')
  async releaseLocks(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.releaseLocks(tenantId, req.user.sub)
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned', 'confirmation.supervise')
  @Get('stats')
  async stats(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.stats(tenantId, req.user.sub)
  }

  /** Sidebar badge: due now / scheduled later / blocked for this agent. */
  @RequirePermission('confirmation.view', 'confirmation.view_assigned', 'confirmation.supervise')
  @Get('nav-badge')
  async navBadge(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return runWithPollingPrisma(() =>
      this.confirmation.navBadge(tenantId, req.user.sub, {
        membershipRole: req.user.membershipRole,
      }),
    )
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Get('search/card')
  async searchCard(@Req() req: AuthedRequest, @Query('orderId') orderId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const id = orderId?.trim()
    if (!id) throw new BadRequestException(apiMessage('inventory.orderNotFound'))
    const scope = await this.stores.scopeForRequest(req.user, tenantId)
    await this.stores.assertOrder(scope, tenantId, id)
    return this.confirmation.searchOrderCard(
      tenantId,
      req.user.sub,
      req.user.membershipRole ?? MembershipRole.AGENT,
      id,
      this.stores.resolve(scope),
    )
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Get('search')
  async search(@Req() req: AuthedRequest, @Query('q') q?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const boutiqueIds = this.stores.resolve(await this.stores.scopeForRequest(req.user, tenantId))
    return this.confirmation.searchOrders(
      tenantId,
      req.user.sub,
      req.user.membershipRole ?? MembershipRole.AGENT,
      q ?? '',
      boutiqueIds,
    )
  }

  @SkipThrottle()
  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Post('search/open')
  async searchOpen(@Req() req: AuthedRequest, @Body() body: { orderId?: string; parkedOrderId?: string }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const orderId = body?.orderId?.trim()
    if (!orderId) throw new BadRequestException(apiMessage('inventory.orderNotFound'))
    const scope = await this.stores.scopeForRequest(req.user, tenantId)
    await this.stores.assertOrder(scope, tenantId, orderId)
    return this.confirmation.openSearchedOrder(
      tenantId,
      req.user.sub,
      req.user.membershipRole ?? MembershipRole.AGENT,
      orderId,
      { boutiqueIds: this.stores.resolve(scope), parkedOrderId: body?.parkedOrderId },
    )
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Post('search/return')
  async searchReturn(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.returnFromSearch(tenantId, req.user.sub)
  }

  @SkipThrottle()
  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Get('next')
  async next(@Req() req: AuthedRequest, @Query('orderId') orderId?: string, @Query('order') order?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const wanted = orderId?.trim() || order?.trim() || undefined
    return this.confirmation.next(tenantId, req.user.sub, wanted ? { orderId: wanted } : undefined)
  }

  /** Cold load of Appels à confirmer: session + first card in one round trip. */
  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Get('boot')
  async boot(@Req() req: AuthedRequest, @Query('orderId') orderId?: string, @Query('order') order?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const t0 = Date.now()
    const session = await this.confirmation.sessionState(tenantId, req.user.sub)
    const wanted = orderId?.trim() || order?.trim() || undefined
    const next =
      session?.state === 'ACTIVE'
        ? await this.confirmation.next(tenantId, req.user.sub, {
            skipPresenceCheck: true,
            ...(wanted ? { orderId: wanted } : {}),
          })
        : null
    return { session, next, elapsedMs: Date.now() - t0 }
  }

  /** The next order after the current one, reserved and fully loaded (the app calls it while the agent works). */
  @SkipThrottle()
  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Get('prefetch')
  async prefetch(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.prefetchCard(tenantId, req.user.sub)
  }

  @SkipThrottle()
  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Post('heartbeat')
  async heartbeat(@Req() req: AuthedRequest, @Body() body?: { orderId?: string }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.heartbeat(tenantId, req.user.sub, body?.orderId)
  }

  /** Call screen keep-alive: heartbeat + stats + nav-badge in one round trip. */
  @SkipThrottle()
  @RequirePermission('confirmation.view', 'confirmation.view_assigned', 'confirmation.supervise')
  @Post('pulse')
  async pulse(@Req() req: AuthedRequest, @Body() body?: { orderId?: string }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.pulse(
      tenantId,
      req.user.sub,
      body?.orderId,
      req.user.membershipRole,
    )
  }

  /** Rappels programmés — supervision uniquement (KPIs / diagnostic). */
  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Get('my-callbacks')
  @TenantRoles(...ALL)
  async myCallbacks(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.myCallbacks(tenantId, req.user.sub)
  }

  /** Tous les rappels programmés (à venir + en retard) — supervision uniquement. */
  @RequirePermission('confirmation.view', 'confirmation.supervise')
  @Get('scheduled-callbacks')
  @TenantRoles(...ALL)
  async scheduledCallbacks(@Req() req: AuthedRequest, @Query('boutiqueId') boutiqueId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const boutiqueIds = this.stores.resolve(
      await this.stores.scopeForRequest(req.user, tenantId),
      boutiqueId,
    )
    return this.confirmation.listScheduledCallbacks(tenantId, { boutiqueIds })
  }

  @RequirePermission('confirmation.act')
  @Post('outcome')
  async outcome(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      outcome: CallOutcome
      reason?: string
      recallPreset?: RecallPreset
      callbackAt?: string
      confirmStatus?: ConfirmStatusTarget
      /** « Confirmer · livrer plus tard » (YYYY-MM-DD, recall the day before release, optional note). */
      deliverySchedule?: { date?: unknown; recallBeforeShip?: unknown; note?: unknown }
      orderIds?: string[]
      /** Client already has N+1 prefetched — faster promote path (still returns cards). */
      skipNext?: boolean
      /** Idempotency key for this click. */
      clientMutationId?: string
      /** OCC: Order.updatedAt ISO from the card. */
      expectedUpdatedAt?: string
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const confirmStatus =
      body.confirmStatus && CONFIRM_STATUS_TARGETS.includes(body.confirmStatus)
        ? body.confirmStatus
        : undefined
    if (body.orderIds?.length) {
      await this.stores.assertOrders(await this.stores.scopeForRequest(req.user, tenantId), tenantId, body.orderIds)
    }
    try {
      return await this.confirmation.applyOutcome({
        tenantId,
        agentUserId: req.user.sub,
        outcome: body.outcome,
        reason: body.reason,
        recallPreset: body.recallPreset,
        callbackAt: body.callbackAt,
        confirmStatus,
        deliverySchedule: parseDeliverySchedule(body.deliverySchedule),
        orderIds: body.orderIds,
        skipNext: body.skipNext === true,
        clientMutationId: body.clientMutationId,
        expectedUpdatedAt: body.expectedUpdatedAt,
      })
    } catch (err) {
      this.confirmation.logRejectedOutcome(
        { tenantId, agentUserId: req.user.sub, outcome: body.outcome, orderIds: body.orderIds },
        err,
      )
      throw err
    }
  }

  @RequirePermission('confirmation.act')
  @Post('recall-outcome')
  async recallOutcome(
    @Req() req: AuthedRequest,
    @Body() body: { outcome?: unknown; date?: unknown; reason?: unknown; orderId?: unknown },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const outcome = RECALL_OUTCOMES.find((o) => o === body.outcome)
    if (!outcome) throw new BadRequestException(apiMessage('confirmation.unknownOutcome'))
    try {
      return await this.confirmation.applyRecallOutcome(tenantId, req.user.sub, {
        outcome,
        date: typeof body.date === 'string' ? body.date : undefined,
        reason: typeof body.reason === 'string' ? body.reason.slice(0, 500) : undefined,
        orderId: typeof body.orderId === 'string' ? body.orderId : undefined,
      })
    } catch (err) {
      this.confirmation.logRejectedWrite(
        {
          tenantId,
          agentUserId: req.user.sub,
          route: 'recall-outcome',
          orderId: typeof body.orderId === 'string' ? body.orderId : undefined,
          outcome: typeof body.outcome === 'string' ? body.outcome : undefined,
        },
        err,
      )
      throw err
    }
  }

  /** Retired: agents must record an outcome. Old clients get 410. Internal skip() stays for recall-outcome. */
  @RequirePermission('confirmation.act')
  @Post('skip')
  skip() {
    throw new GoneException(apiMessage('confirmation.skipRetired'))
  }

  /** Cancel one same-phone sibling as a duplicate; the current call stays open. */
  @RequirePermission('confirmation.act')
  @Post('siblings/:orderId/cancel-duplicate')
  async cancelSiblingDuplicate(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.stores.assertOrder(await this.stores.scopeForRequest(req.user, tenantId), tenantId, orderId)
    return this.confirmation.cancelSiblingDuplicate(tenantId, req.user.sub, orderId)
  }

  @RequirePermission('confirmation.act')
  @Post('undo/:attemptId')
  async undo(@Req() req: AuthedRequest, @Param('attemptId') attemptId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    try {
      return await this.confirmation.undo(tenantId, req.user.sub, attemptId)
    } catch (err) {
      this.confirmation.logRejectedWrite(
        { tenantId, agentUserId: req.user.sub, route: 'undo', orderId: attemptId },
        err,
      )
      throw err
    }
  }

  /** Lecture OK pour agents (allowAgentFilters, slaHours…). */
  @RequirePermission(...PAGE_VIEW_READ_KEYS, 'settings.confirmation')
  @Get('settings')
  async getSettings(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.getSettings(tenantId)
  }

  /** Patch réservé OWNER / TENANT_ADMIN (priorisation, poids…). */
  @RequirePermission('settings.confirmation')
  @Patch('settings')
  async patchSettings(
    @Req() req: AuthedRequest,
    @Body() body: Partial<TenantConfirmationSettingsDto>,
  ) {
    const role = req.user.membershipRole
    const isManager =
      role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN
    if (!isManager) {
      throw new ForbiddenException(apiMessage('shipping.adminOnly'))
    }
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.updateSettings(tenantId, body)
  }

  /** Scores + tiers agents (Supervision, Utilisateurs). */
  @RequirePermission('confirmation.supervise', 'settings.confirmation')
  @Get('agent-scores')
  @TenantRoles(...ALL)
  async listAgentScores(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scores = await this.agentScores.listScores(tenantId)
    return { scores, computedAt: scores[0]?.computedAt ?? null }
  }

  /** Recalcul immédiat des scores (sinon chaque nuit vers 03:15). */
  @RequirePermission('settings.confirmation')
  @Post('agent-scores/recompute')
  @TenantRoles(...MANAGERS)
  async recomputeAgentScores(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const scores = await this.agentScores.computeForTenant(tenantId)
    return { scores, computedAt: scores[0]?.computedAt ?? null }
  }

  /** Épinglage manuel du tier d'un agent (null = revenir au calculé). */
  @RequirePermission('settings.confirmation')
  @Patch('agent-scores/:userId/pin')
  @TenantRoles(...MANAGERS)
  async pinAgentTier(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
    @Body() body: { tier?: 'A' | 'B' | 'C' | null },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const tier =
      body?.tier === 'A' || body?.tier === 'B' || body?.tier === 'C' ? body.tier : null
    return this.agentScores.setPinnedTier(tenantId, userId, tier)
  }

  @RequirePermission('confirmation.supervise')
  @Get('assignment/supervision')
  @TenantRoles(...ALL)
  async assignmentSupervision(@Req() req: AuthedRequest, @Query('boutiqueId') boutiqueId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const boutiqueIds = this.stores.resolve(
      await this.stores.scopeForRequest(req.user, tenantId),
      boutiqueId,
    )
    return this.assignments.supervision(tenantId, boutiqueIds)
  }

  @RequirePermission('orders.assign')
  @Post('assignment/orders/:id/reassign')
  @TenantRoles(...ALL)
  async assignmentReassign(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { userId: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.stores.assertOrder(await this.stores.scopeForRequest(req.user, tenantId), tenantId, id)
    return this.assignments.reassign(tenantId, id, body.userId)
  }

  @RequirePermission('orders.assign')
  @Post('assignment/reassign-offline')
  @TenantRoles(...ALL)
  async assignmentReassignOffline(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const settings = await this.confirmation.getSettings(tenantId)
    return {
      reassigned: await this.assignments.reassignOffline(tenantId, settings.assignmentOfflineMin ?? 15),
    }
  }

  @RequirePermission('confirmation.supervise', 'orders.assign')
  @Get('unreachable')
  @TenantRoles(...ALL)
  async unreachable(@Req() req: AuthedRequest, @Query('boutiqueId') boutiqueId?: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const boutiqueIds = this.stores.resolve(
      await this.stores.scopeForRequest(req.user, tenantId),
      boutiqueId,
    )
    return this.confirmation.listUnreachable(tenantId, boutiqueIds)
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned', 'confirmation.supervise')
  @Get('orders/:id/attempts')
  async attempts(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.stores.assertOrder(await this.stores.scopeForRequest(req.user, tenantId), tenantId, id)
    return this.confirmation.listAttempts(tenantId, id)
  }

  @RequirePermission('confirmation.view', 'confirmation.view_assigned')
  @Patch('prefs')
  async prefs(@Req() req: AuthedRequest, @Body() body: ConfirmationPrefs) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.savePrefs(tenantId, req.user.sub, body)
  }

  @RequirePermission('confirmation.act', 'orders.edit')
  @Post('order/:id/upsell-offer-proposed')
  async markUpsellOfferProposed(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.stores.assertOrder(await this.stores.scopeForRequest(req.user, tenantId), tenantId, id)
    return this.confirmation.markUpsellOfferProposed(tenantId, req.user.sub, id)
  }

  @RequirePermission('confirmation.act', 'orders.edit')
  @Patch('order/:id')
  async patchOrder(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body()
    body: {
      customerName?: string
      customerPhone?: string
      shippingAddress?: string
      shippingGov?: string
      shippingCity?: string
      shippingLocality?: string | null
      shippingLandmark?: string | null
      shippingZip?: string | null
      shippingFee?: number
      shippingFeeWaiveReason?: string
      shippingNotes?: string
      deliveryNote?: string | null
      internalNote?: string | null
      packageOpen?: boolean | null
      lines?: Array<{
        title: string
        quantity: number
        unitPrice: number
        variantTitle?: string
        imageUrl?: string
        variantId?: string | null
        productId?: string | null
        mappingStatus?: string
        channelDiscountPct?: number
      }>
      offerChange?: { lineIndex: number; units: number; reason?: string }
      addOffer?: { variantId: string; units: number }
      replaceLine?: { lineIndex: number; variantId: string }
      removeLine?: { lineIndex: number }
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.stores.assertOrder(await this.stores.scopeForRequest(req.user, tenantId), tenantId, id)
    try {
      return await this.confirmation.patchOrder(tenantId, req.user.sub, id, body as never, req.user.membershipRole)
    } catch (err) {
      this.confirmation.logRejectedWrite(
        { tenantId, agentUserId: req.user.sub, route: 'patch-order', orderId: id },
        err,
      )
      throw err
    }
  }

  @RequirePermission('settings.confirmation')
  @Patch('members/:membershipId/daily-goal')
  @TenantRoles(...ALL)
  async setGoal(
    @Req() req: AuthedRequest,
    @Param('membershipId') membershipId: string,
    @Body() body: { goal: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.setDailyGoal(tenantId, membershipId, Number(body.goal))
  }

  // ─── Supervision ─────────────────────────────────────────────

  @RequirePermission('confirmation.supervise')
  @Get('supervisor/dual-handled')
  @TenantRoles(...ALL)
  async supervisorDualHandled(
    @Req() req: AuthedRequest,
    @Query('hours') hours?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const h = Math.min(168, Math.max(1, Number(hours) || 48))
    return this.supervisor.dualHandledOrders(tenantId, h)
  }

  @RequirePermission('confirmation.supervise')
  @Get('supervisor/board')
  @TenantRoles(...ALL)
  async supervisorBoard(
    @Req() req: AuthedRequest,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('agentIds') agentIds?: string,
    @Query('teamId') teamId?: string,
    @Query('status') status?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const boutiqueIds = this.stores.resolve(
      await this.stores.scopeForRequest(req.user, tenantId),
      boutiqueId,
    )
    return this.supervisor.board(tenantId, boutiqueIds, {
      from,
      to,
      agentIds: splitIds(agentIds),
      teamId,
      status,
    })
  }

  @RequirePermission('confirmation.supervise')
  @Get('supervisor/agents/:userId')
  @TenantRoles(...ALL)
  async supervisorAgent(
    @Req() req: AuthedRequest,
    @Param('userId') userId: string,
    @Query('boutiqueId') boutiqueId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const boutiqueIds = this.stores.resolve(
      await this.stores.scopeForRequest(req.user, tenantId),
      boutiqueId,
    )
    return this.supervisor.agentDetail(tenantId, userId, boutiqueIds, { from, to })
  }

  @RequirePermission('confirmation.supervise')
  @Post('supervisor/release/:orderId')
  @TenantRoles(...ALL)
  async supervisorRelease(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    await this.stores.assertOrder(await this.stores.scopeForRequest(req.user, tenantId), tenantId, orderId)
    return this.supervisor.releaseLock(tenantId, orderId, req.user.sub)
  }

  @RequirePermission('confirmation.supervise')
  @Post('supervisor/force-presence')
  @TenantRoles(...ALL)
  async supervisorForcePresence(
    @Req() req: AuthedRequest,
    @Body() body: { userId: string; status: 'PAUSE' | 'OFFLINE'; pauseReason?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.forcePresence(tenantId, body.userId, body.status, body.pauseReason)
  }

  @RequirePermission('settings.confirmation')
  @Get('dispatch-rules')
  @TenantRoles(...ALL)
  async listRules(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.listRules(tenantId)
  }

  @RequirePermission('settings.confirmation')
  @Post('dispatch-rules')
  @TenantRoles(...ALL)
  async upsertRule(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      id?: string
      name: string
      sortOrder?: number
      conditions?: Record<string, unknown>
      targetType: 'AGENT' | 'TEAM' | 'POOL'
      targetId?: string | null
      teamId?: string | null
      enabled?: boolean
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.upsertRule(tenantId, body)
  }

  @RequirePermission('settings.confirmation')
  @Delete('dispatch-rules/:id')
  @TenantRoles(...ALL)
  async deleteRule(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.deleteRule(tenantId, id)
  }

  @RequirePermission('settings.confirmation')
  @Get('teams')
  @TenantRoles(...ALL)
  async listTeams(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.listTeams(tenantId)
  }

  @RequirePermission('settings.confirmation')
  @Post('teams')
  @TenantRoles(...ALL)
  async upsertTeam(
    @Req() req: AuthedRequest,
    @Body() body: { id?: string; name: string; memberUserIds?: string[] },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.upsertTeam(tenantId, body)
  }
}

const RECALL_OUTCOMES = ['ship_ok', 'reschedule', 'cancel'] as const

function splitIds(raw?: string): string[] | undefined {
  if (!raw?.trim()) return undefined
  const ids = raw
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
  return ids.length ? ids : undefined
}

function parseDeliverySchedule(
  raw: { date?: unknown; recallBeforeShip?: unknown; note?: unknown } | undefined,
): { date: string; recallBeforeShip: boolean; note?: string } | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  if (typeof raw.date !== 'string') throw new BadRequestException(apiMessage('scheduledDelivery.invalid'))
  return {
    date: raw.date,
    recallBeforeShip: raw.recallBeforeShip !== false,
    ...(typeof raw.note === 'string' && raw.note.trim() ? { note: raw.note.slice(0, 500) } : {}),
  }
}
