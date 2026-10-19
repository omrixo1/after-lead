import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { AgentPresenceStatus, MembershipRole } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { AssignmentService } from './assignment.service'
import { ConfirmationQueueEventsService } from './confirmation-queue-events.service'
import { ConfirmationService } from './confirmation.service'
import { ConfirmationSupervisorService } from './confirmation-supervisor.service'
import {
  CONFIRM_STATUS_TARGETS,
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
  ) {}

  /**
   * SSE tenant-scoped. Auth: Bearer (fetch) — le client appelle /next pour le lock.
   * Event: order.available
   */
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

  @Get('supervisor/stream')
  @TenantRoles(...MANAGERS)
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

  @Get('session')
  async session(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.sessionState(tenantId, req.user.sub)
  }

  @Post('session/start')
  async start(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.startSession(tenantId, req.user.sub)
  }

  @Post('session/pause')
  async pause(
    @Req() req: AuthedRequest,
    @Body() body?: { pauseReason?: PauseReason | string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.pauseSession(tenantId, req.user.sub, body?.pauseReason)
  }

  @Post('session/resume')
  async resume(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.resumeSession(tenantId, req.user.sub)
  }

  @Post('session/end')
  async end(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.endSession(tenantId, req.user.sub)
  }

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

  @Post('release-locks')
  async releaseLocks(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.releaseLocks(tenantId, req.user.sub)
  }

  @Get('stats')
  async stats(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.stats(tenantId, req.user.sub)
  }

  @Get('next')
  async next(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.next(tenantId, req.user.sub)
  }

  @Post('heartbeat')
  async heartbeat(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.heartbeat(tenantId, req.user.sub)
  }

  /** Rappels programmés — supervision uniquement (KPIs / diagnostic). */
  @Get('my-callbacks')
  @TenantRoles(...MANAGERS)
  async myCallbacks(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.myCallbacks(tenantId, req.user.sub)
  }

  /** Tous les rappels programmés (à venir + en retard) — supervision uniquement. */
  @Get('scheduled-callbacks')
  @TenantRoles(...MANAGERS)
  async scheduledCallbacks(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.listScheduledCallbacks(tenantId)
  }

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
      orderIds?: string[]
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const confirmStatus =
      body.confirmStatus && CONFIRM_STATUS_TARGETS.includes(body.confirmStatus)
        ? body.confirmStatus
        : undefined
    return this.confirmation.applyOutcome({
      tenantId,
      agentUserId: req.user.sub,
      outcome: body.outcome,
      reason: body.reason,
      recallPreset: body.recallPreset,
      callbackAt: body.callbackAt,
      confirmStatus,
      orderIds: body.orderIds,
    })
  }

  @Post('skip')
  async skip(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.skip(tenantId, req.user.sub)
  }

  @Post('undo/:attemptId')
  async undo(@Req() req: AuthedRequest, @Param('attemptId') attemptId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.undo(tenantId, req.user.sub, attemptId)
  }

  /** Lecture OK pour agents (scripts, allowAgentFilters, slaHours…). */
  @Get('settings')
  async getSettings(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.getSettings(tenantId)
  }

  /** Patch réservé OWNER / TENANT_ADMIN (priorisation, poids, scripts…). */
  @Patch('settings')
  async patchSettings(
    @Req() req: AuthedRequest,
    @Body() body: Partial<TenantConfirmationSettingsDto>,
  ) {
    const role = req.user.membershipRole
    const isManager =
      role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN
    if (!isManager) {
      throw new ForbiddenException('Réservé aux administrateurs')
    }
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.updateSettings(tenantId, body)
  }

  @Get('assignment/supervision')
  @TenantRoles(...MANAGERS)
  async assignmentSupervision(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.assignments.supervision(tenantId)
  }

  @Post('assignment/orders/:id/reassign')
  @TenantRoles(...MANAGERS)
  async assignmentReassign(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { userId: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.assignments.reassign(tenantId, id, body.userId)
  }

  @Post('assignment/reassign-offline')
  @TenantRoles(...MANAGERS)
  async assignmentReassignOffline(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const settings = await this.confirmation.getSettings(tenantId)
    return {
      reassigned: await this.assignments.reassignOffline(tenantId, settings.assignmentOfflineMin ?? 15),
    }
  }

  @Get('unreachable')
  @TenantRoles(...MANAGERS)
  async unreachable(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.listUnreachable(tenantId)
  }

  @Get('orders/:id/attempts')
  async attempts(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.listAttempts(tenantId, id)
  }

  @Patch('prefs')
  async prefs(@Req() req: AuthedRequest, @Body() body: ConfirmationPrefs) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.savePrefs(tenantId, req.user.sub, body)
  }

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
      shippingFee?: number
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
      }>
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.patchOrder(tenantId, req.user.sub, id, body)
  }

  @Patch('members/:membershipId/daily-goal')
  @TenantRoles(...MANAGERS)
  async setGoal(
    @Req() req: AuthedRequest,
    @Param('membershipId') membershipId: string,
    @Body() body: { goal: number },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.confirmation.setDailyGoal(tenantId, membershipId, Number(body.goal))
  }

  // ─── Supervision ─────────────────────────────────────────────

  @Get('supervisor/board')
  @TenantRoles(...MANAGERS)
  async supervisorBoard(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.board(tenantId)
  }

  @Post('supervisor/release/:orderId')
  @TenantRoles(...MANAGERS)
  async supervisorRelease(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.releaseLock(tenantId, orderId)
  }

  @Post('supervisor/force-presence')
  @TenantRoles(...MANAGERS)
  async supervisorForcePresence(
    @Req() req: AuthedRequest,
    @Body() body: { userId: string; status: 'PAUSE' | 'OFFLINE'; pauseReason?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.forcePresence(tenantId, body.userId, body.status, body.pauseReason)
  }

  @Get('dispatch-rules')
  @TenantRoles(...MANAGERS)
  async listRules(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.listRules(tenantId)
  }

  @Post('dispatch-rules')
  @TenantRoles(...MANAGERS)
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

  @Delete('dispatch-rules/:id')
  @TenantRoles(...MANAGERS)
  async deleteRule(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.deleteRule(tenantId, id)
  }

  @Get('teams')
  @TenantRoles(...MANAGERS)
  async listTeams(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.listTeams(tenantId)
  }

  @Post('teams')
  @TenantRoles(...MANAGERS)
  async upsertTeam(
    @Req() req: AuthedRequest,
    @Body() body: { id?: string; name: string; memberUserIds?: string[] },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.supervisor.upsertTeam(tenantId, body)
  }
}
