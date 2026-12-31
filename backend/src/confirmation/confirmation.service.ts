import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { ModuleRef } from '@nestjs/core'
import {
  AgentPresenceStatus,
  ConfirmationLockKind,
  MembershipRole,
  OrderCancelReason,
  OrderStatus,
  Prisma,
  UpsellPointStatus,
} from '@prisma/client'

import {
  cleanCustomerName,
  formatTnPhoneDisplay,
  normalizeTnPhone,
  phoneSearchDigits,
  type NormalizedOrderLine,
} from '../apps/core/normalized-order'
import { computeSellDelta } from '../analytics/sell-delta'
import { canTransition } from '../apps/core/order-status'
import { apiMessage } from '../common/api-text'
import { addressDetailsPatch } from '../orders/address-details'
import {
  attachShippingFeeWaiveReason,
  isShippingFeeLowered,
  parseCustomerShippingFee,
  parseShippingFeeWaiveReason,
  shippingFeeHistoryFields,
} from '../orders/customer-shipping-fee'
import { phoneNormalizedOf, samePhoneLookupWhere } from '../orders/phone-normalized'
import { assertDelegationInGovernorate, assertZoneComplete, zoneRequiredFor } from '../orders/delegation-guard'
import { StepTimer } from '../common/step-timer'
import { jobTenantIds, jobTenantIdSql } from '../common/jobs-scope'
import { reasonWithCode, storedReason } from '../common/stored-reason'
import { dbTrafficMeter } from '../prisma/db-traffic-meter'
import type { StoredOrderLine } from '../inventory/inventory.types'
import { SHIPPING_EDITED_TAG } from '../orders/shipping-tag'
import {
  effectiveLineDiscountPcts,
  lineDiscountAmount,
  lineNetPrice,
  orderDiscountLabel,
  reapplyChannelDiscount,
  totalLineDiscount,
  computeOffer,
  INTIGO_COURIER_NOTE_MAX,
  isCountedAgentConfirmation,
} from '@afterlead/shared'
import { syncCourierNoteToCarrier, type CourierNoteSync } from '../orders/courier-note-sync'
import { OffersService } from '../inventory/offers.service'
import { StockService } from '../inventory/stock.service'
import { KitCandidatesService } from '../inventory/kit-candidates.service'
import { appendOrderEvents } from '../orders/order-domain-events'
import { firstEnabledStageId } from '../orders/order-stages'
import { OrderTransitionService } from '../orders/order-transition.service'
import { WmsPrepackService } from '../inventory/wms-prepack.service'
import { RECALL_TASK_SELECT, dayOf, isRecallTask, isScheduleHeld } from '../orders/scheduled-delivery'
import type { RecallOutcome, ScheduledDeliveryService, SchedulePlan } from '../shipping/scheduled-delivery.service'
import { PrismaService } from '../prisma/prisma.service'
import { sanitizePermissionKeys } from '../team/permissions'
import { resolveAgentPrioritySettings } from './agent-priority'
import { AssignmentService } from './assignment.service'
import {
  defaultCallOutcomeRules,
  isCallOutcomeEnabled,
  normalizeCallOutcomeRules,
  validateOutcomeRules,
  type CallOutcomeRule,
} from './call-outcome-rules'
import {
  applyRelancePlanToRules,
  defaultRelancePlan,
  normalizeRelancePlan,
  packCallOutcomeStorage,
  defaultPostponeCallbackAt,
  planClientReportCap,
  planNoContactFromRelance,
  unpackCallOutcomeStorage,
  type RelancePlan,
  type RelanceWho,
} from './relance-plan'
import {
  blockedNeedsReviewWhere,
  claimableBaseWhere,
  claimableOrderWhere,
  claimableStatusDueWhere,
  isCallScreenLockKeepable,
  isStillInConfirmationStage,
  scheduledLaterWhere,
} from './confirmation-claimable'
import { ConfirmationClaimService } from './confirmation-claim.service'
import { ConfirmationQueueEventsService } from './confirmation-queue-events.service'
import { StoreAccessService } from '../common/tenant/store-access.service'
import {
  addMinutesClampedToWorkday,
  isWithinCallHours,
  nextCallWindowOpenAt,
  normalizeCallHoursFields,
  resolveRecallAt,
  toCallHours,
} from './confirmation-schedule'
import {
  effectiveStatusSlaHours,
  parseStatusSlaHours,
} from './status-sla'
import { UpsellPointsService } from './upsell-points.service'
import { carryLineSource, lineSourceFor, originalsOf, originalUnitsByProduct } from './order-line-source'
import {
  DEFAULT_CONFIRMATION_SETTINGS,
  DEFAULT_PRIORITY_WEIGHTS,
  HEARTBEAT_EXTEND_MS,
  LOCK_TTL_MS,
  PREFETCH_TTL_MS,
  normalizeInactiveAfterMinutes,
  normalizeInactiveFallback,
  INACTIVE_AFTER_MINUTES_MIN,
  PRESENCE_TOUCH_MS,
  UNDO_WINDOW_MS,
  displayProductTitle,
  isClientRecallOutcome,
  isNoContactOutcome,
  normalizePriorityOrder,
  slaMsFromHours,
  type CallOutcome,
  type ConfirmStatusTarget,
  type ConfirmationPrefs,
  type DispatchMode,
  type PauseReason,
  type PriorityWeights,
  type RecallPreset,
  type TenantConfirmationSettingsDto,
} from './confirmation.types'
import {
  assertLiveCurrentLock,
  atomicUpsertOrderLock,
  atomicUpsertPhoneLock,
  readLatestAgentLockRelease,
  readLockHolder,
  releasedByMessage,
  renewOrReacquireLock,
  takenByMessage,
  type HeartbeatLockResult,
} from './confirmation-lock'
import { moneyAmountText, moneyText } from '../common/money-text'
import { ordersVersion } from '../orders/orders-events.service'

/** In-process AgentPresence touch throttle (`tenantId:userId` → epoch ms of last WRITE). */
const presenceTouchMemory = new Map<string, number>()
const PRESENCE_TOUCH_MEMORY_TTL_MS = 10 * 60 * 1000

/** Test helper — clears the presence touch write throttle map. */
export function resetPresenceTouchMemoryForTests() {
  presenceTouchMemory.clear()
}

function prunePresenceTouchMemory(nowMs: number) {
  for (const [key, writtenAt] of presenceTouchMemory) {
    if (nowMs - writtenAt > PRESENCE_TOUCH_MEMORY_TTL_MS) {
      presenceTouchMemory.delete(key)
    }
  }
}

@Injectable()
export class ConfirmationService {
  private readonly logger = new Logger(ConfirmationService.name)
  /** Short TTL cache — settings/prefs are not on the claim RTT budget. */
  private readonly settingsCache = new Map<
    string,
    { at: number; value: TenantConfirmationSettingsDto }
  >()
  private readonly prefsCache = new Map<
    string,
    { at: number; value: ConfirmationPrefs }
  >()
  private readonly sessionCache = new Map<
    string,
    { at: number; value: Awaited<ReturnType<ConfirmationService['activeSession']>> }
  >()
  private static readonly CACHE_TTL_MS = 30_000
  private static readonly SESSION_TTL_MS = 5_000
  /** Throttle lock sweep on hot paths (session poll) — cron still sweeps via claim.releaseExpired. */
  private static readonly SWEEP_TTL_MS = 5_000
  private static readonly NAV_BADGE_TTL_MS = 15_000

  private readonly navBadgeCache = new Map<
    string,
    {
      at: number
      version: number
      value: {
        dueNow: number
        scheduledLater: number
        blocked: number
        nextCallbackAt: string | null
        nextCallbackRef: string | null
      }
    }
  >()
  private lastLockSweepAt = 0

  constructor(
    private readonly prisma: PrismaService,
    private readonly queueEvents: ConfirmationQueueEventsService,
    private readonly transitions: OrderTransitionService,
    private readonly claim: ConfirmationClaimService,
    @Optional() private readonly stock?: StockService,
    @Optional() private readonly assignments?: AssignmentService,
    @Optional() private readonly upsellPoints?: UpsellPointsService,
    @Optional() private readonly stores?: StoreAccessService,
    @Optional() private readonly offers?: OffersService,
    @Optional() private readonly moduleRef?: ModuleRef,
    @Optional() private readonly kitCandidates?: KitCandidatesService,
  ) {
    this.stock?.setQueueEvents(this.queueEvents)
  }

  /** Lazy: the shipping module depends on confirmation settings (no import cycle at boot). */
  private async scheduledDelivery(): Promise<ScheduledDeliveryService> {
    const { ScheduledDeliveryService: Service } = await import('../shipping/scheduled-delivery.service')
    const svc = this.moduleRef?.get(Service, { strict: false })
    if (!svc) throw new Error('ScheduledDeliveryService unavailable')
    return svc
  }

  async getMembership(tenantId: string, userId: string) {
    const m = await this.prisma.membership.findUnique({
      where: { userId_tenantId: { userId, tenantId } },
    })
    if (!m || m.disabledAt) throw new BadRequestException(apiMessage('confirmation.memberInactive'))
    return m
  }

  async sessionState(tenantId: string, agentUserId: string) {
    // Hot path: throttle sweep + Promise.all independent reads (target ≤ 8 queries).
    await this.releaseExpiredLocksThrottled()

    const [session, agent, membership, settings] = await Promise.all([
      this.activeSession(tenantId, agentUserId),
      this.prisma.user.findUnique({
        where: { id: agentUserId },
        select: { id: true, fullName: true, email: true },
      }),
      this.getMembership(tenantId, agentUserId),
      this.getSettingsCached(tenantId),
    ])
    const prefs = await this.prefsFromMembership(tenantId, agentUserId, membership)

    // Presence keepalive is owned by the queue SSE stream — skip it here to stay ≤ 8 queries.
    const statsP = this.stats(tenantId, agentUserId, prefs, {
      membership,
      session,
      settings,
      skipSweep: true,
    })
    const lockP = session
      ? this.prisma.confirmationLock.findFirst({
          where: {
            agentUserId,
            kind: ConfirmationLockKind.CURRENT,
            expiresAt: { gt: new Date() },
          },
          include: {
            order: {
              select: {
                status: true,
                callbackAt: true,
                needsReviewAt: true,
                deliveryNotBefore: true,
                scheduleReleasedAt: true,
                recallBeforeShip: true,
              },
            },
          },
        })
      : Promise.resolve(null)
    const [stats, lockRow] = await Promise.all([statsP, lockP])

    let currentLock = lockRow
    if (currentLock) {
      const order = currentLock.order
      if (!order || !this.isCallScreenLockKeepable(order)) {
        await this.prisma.confirmationLock.deleteMany({
          where: { orderId: currentLock.orderId, tenantId: currentLock.tenantId },
        })
        this.queueEvents.notifyOrderAvailable(currentLock.tenantId, {
          reason: 'lock_released',
          orderId: currentLock.orderId,
        })
        currentLock = null
      }
    }

    let state: 'NO_SESSION' | 'ACTIVE' | 'PAUSED' | 'ENDED' = 'NO_SESSION'
    if (session) {
      state = session.pausedAt ? 'PAUSED' : 'ACTIVE'
    }

    const callHoursOpen = isWithinCallHours(new Date(), settings)
    return {
      state,
      session: session
        ? {
            id: session.id,
            startedAt: session.startedAt.toISOString(),
            pausedAt: session.pausedAt?.toISOString() ?? null,
            pausedMs: session.pausedMs,
            processedCount: session.processedCount,
            confirmedCount: session.confirmedCount,
          }
        : null,
      agent: {
        id: agentUserId,
        name: agent?.fullName?.trim() || agent?.email || 'Agent',
      },
      prefs,
      stats,
      currentOrderId: currentLock?.orderId ?? null,
      callHoursOpen,
      callHoursNextOpenAt: callHoursOpen
        ? null
        : (nextCallWindowOpenAt(new Date(), settings)?.toISOString() ?? null),
    }
  }

  async startSession(tenantId: string, agentUserId: string) {
    const settings = await this.getSettings(tenantId)
    if (!isWithinCallHours(new Date(), settings)) {
      throw new ForbiddenException(
        apiMessage('confirmation.outsideHoursStart'),
      )
    }
    const existing = await this.activeSession(tenantId, agentUserId)
    if (existing) {
      if (existing.pausedAt) return this.resumeSession(tenantId, agentUserId)
      await this.claim.adoptAgentLocks(agentUserId, existing.id, tenantId)
      await this.setPresence(tenantId, agentUserId, AgentPresenceStatus.ONLINE)
      return this.sessionState(tenantId, agentUserId)
    }
    const created = await this.prisma.confirmationSession.create({
      data: { tenantId, agentUserId },
    })
    await this.claim.adoptAgentLocks(agentUserId, created.id, tenantId)
    await this.setPresence(tenantId, agentUserId, AgentPresenceStatus.ONLINE)
    return this.sessionState(tenantId, agentUserId)
  }

  async pauseSession(
    tenantId: string,
    agentUserId: string,
    pauseReason?: PauseReason | string,
  ) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    if (session.pausedAt) return this.sessionState(tenantId, agentUserId)
    await this.claim.releaseAgentLocks({
      tenantId,
      agentUserId,
      sessionId: session.id,
    })
    await this.prisma.confirmationSession.update({
      where: { id: session.id },
      data: { pausedAt: new Date() },
    })
    await this.setPresence(
      tenantId,
      agentUserId,
      AgentPresenceStatus.PAUSE,
      pauseReason ?? 'break',
    )
    this.queueEvents.notifyOrderAvailable(tenantId, { reason: 'lock_released' })
    return this.sessionState(tenantId, agentUserId)
  }

  async resumeSession(tenantId: string, agentUserId: string) {
    const settings = await this.getSettings(tenantId)
    if (!isWithinCallHours(new Date(), settings)) {
      throw new ForbiddenException(
        apiMessage('confirmation.outsideHoursResume'),
      )
    }
    const session = await this.requireActiveSession(tenantId, agentUserId)
    if (!session.pausedAt) return this.sessionState(tenantId, agentUserId)
    const add = Date.now() - session.pausedAt.getTime()
    await this.prisma.confirmationSession.update({
      where: { id: session.id },
      data: {
        pausedAt: null,
        pausedMs: session.pausedMs + Math.max(0, add),
      },
    })
    await this.claim.adoptAgentLocks(agentUserId, session.id, tenantId)
    await this.setPresence(tenantId, agentUserId, AgentPresenceStatus.ONLINE)
    return this.sessionState(tenantId, agentUserId)
  }

  async endSession(tenantId: string, agentUserId: string) {
    const session = await this.activeSession(tenantId, agentUserId)
    if (!session) {
      await this.setPresence(tenantId, agentUserId, AgentPresenceStatus.OFFLINE)
      return this.sessionState(tenantId, agentUserId)
    }
    let pausedMs = session.pausedMs
    if (session.pausedAt) {
      pausedMs += Math.max(0, Date.now() - session.pausedAt.getTime())
    }
    await this.claim.releaseAgentLocks({
      tenantId,
      agentUserId,
      sessionId: session.id,
    })
    await this.prisma.confirmationSession.update({
      where: { id: session.id },
      data: { endedAt: new Date(), pausedAt: null, pausedMs },
    })
    await this.setPresence(tenantId, agentUserId, AgentPresenceStatus.OFFLINE)
    this.queueEvents.notifyOrderAvailable(tenantId, { reason: 'lock_released' })
    return this.sessionState(tenantId, agentUserId)
  }

  /** sendBeacon / tab close — liberate locks without ending session. */
  async releaseLocks(tenantId: string, agentUserId: string) {
    const session = await this.activeSession(tenantId, agentUserId)
    await this.claim.releaseAgentLocks({
      tenantId,
      agentUserId,
      sessionId: session?.id,
    })
    this.queueEvents.notifyOrderAvailable(tenantId, { reason: 'lock_released' })
    return { ok: true }
  }

  /**
   * Queue activity: keeps an ONLINE agent fresh (at most one write per PRESENCE_TOUCH_MS) and puts
   * back ONLINE an agent the stale sweep marked OFFLINE while their session is still running.
   * DB updatedAt only when older than 60s (conditional UPDATE). Memory is set only after a real
   * write — never on the skip path — so the next write is 60s after the last WRITE.
   */
  async touchPresence(
    tenantId: string,
    agentUserId: string,
    session?: { pausedAt: Date | null } | null,
  ) {
    const memKey = `${tenantId}:${agentUserId}`
    const nowMs = Date.now()
    prunePresenceTouchMemory(nowMs)
    const memWrittenAt = presenceTouchMemory.get(memKey) ?? 0
    const memFresh = nowMs - memWrittenAt < PRESENCE_TOUCH_MS

    const presence = await this.prisma.agentPresence.findUnique({
      where: { tenantId_userId: { tenantId, userId: agentUserId } },
    })
    if (!presence) return null
    const now = new Date(nowMs)
    if (presence.status === AgentPresenceStatus.ONLINE) {
      // Skip: leave memory untouched so the throttle clocks from the last WRITE.
      if (memFresh || nowMs - presence.updatedAt.getTime() < PRESENCE_TOUCH_MS) {
        return presence
      }
      const staleBefore = new Date(nowMs - PRESENCE_TOUCH_MS)
      const res = await this.prisma.agentPresence.updateMany({
        where: {
          id: presence.id,
          tenantId,
          updatedAt: { lt: staleBefore },
        },
        data: { updatedAt: now },
      })
      if (res.count > 0) presenceTouchMemory.set(memKey, nowMs)
      return { ...presence, updatedAt: now }
    }
    if (presence.status !== AgentPresenceStatus.OFFLINE) return presence
    const active = session === undefined ? await this.activeSession(tenantId, agentUserId) : session
    if (!active || active.pausedAt) return presence
    await this.setPresence(tenantId, agentUserId, AgentPresenceStatus.ONLINE)
    presenceTouchMemory.set(memKey, nowMs)
    return { ...presence, status: AgentPresenceStatus.ONLINE }
  }

  /** ONLINE agents without queue activity for the tenant's inactiveAfterMinutes → OFFLINE, their locks released. */
  async markStaleAgentsOffline(
    now = new Date(),
    opts?: { jobScope?: boolean },
  ): Promise<number> {
    // Cron only: dev machines restrict to JOBS_TENANT_ALLOWLIST (see jobs-scope).
    const tenantIds = opts?.jobScope ? await jobTenantIds(this.prisma) : null
    if (tenantIds && !tenantIds.length) return 0
    const stale = await this.prisma.$queryRaw<Array<{ tenantId: string; userId: string }>>`
      SELECT ap."tenantId", ap."userId"
      FROM "AgentPresence" ap
      LEFT JOIN "TenantConfirmationSettings" s ON s."tenantId" = ap."tenantId"
      WHERE ap.status = 'ONLINE'
        AND ap."updatedAt" < (${now}::timestamptz AT TIME ZONE 'UTC') - make_interval(
          mins => GREATEST(COALESCE(s."inactiveAfterMinutes", 10), ${INACTIVE_AFTER_MINUTES_MIN}::int)
        )
        ${jobTenantIdSql(tenantIds, 'ap."tenantId"')}
      ORDER BY ap."updatedAt" ASC
      LIMIT 200
    `
    for (const row of stale) {
      const session = await this.activeSession(row.tenantId, row.userId)
      await this.claim.releaseAgentLocks({
        tenantId: row.tenantId,
        agentUserId: row.userId,
        sessionId: session?.id,
      })
      await this.setPresence(row.tenantId, row.userId, AgentPresenceStatus.OFFLINE)
      this.queueEvents.notifyOrderAvailable(row.tenantId, { reason: 'lock_released' })
    }
    return stale.length
  }

  async setPresenceStatus(
    tenantId: string,
    agentUserId: string,
    status: AgentPresenceStatus,
    pauseReason?: string,
  ) {
    if (status === AgentPresenceStatus.PAUSE) {
      return this.pauseSession(tenantId, agentUserId, pauseReason)
    }
    if (status === AgentPresenceStatus.OFFLINE) {
      return this.endSession(tenantId, agentUserId)
    }
    const session = await this.activeSession(tenantId, agentUserId)
    if (!session) await this.startSession(tenantId, agentUserId)
    else if (session.pausedAt) await this.resumeSession(tenantId, agentUserId)
    else await this.setPresence(tenantId, agentUserId, AgentPresenceStatus.ONLINE)
    return this.sessionState(tenantId, agentUserId)
  }

  private async setPresence(
    tenantId: string,
    userId: string,
    status: AgentPresenceStatus,
    pauseReason?: string | null,
  ) {
    const existing = await this.prisma.agentPresence.findUnique({
      where: { tenantId_userId: { tenantId, userId } },
    })
    const now = new Date()
    if (existing) {
      if (existing.status !== status) {
        await this.prisma.agentStatusLog.updateMany({
          where: { tenantId, userId, endedAt: null },
          data: { endedAt: now },
        })
        await this.prisma.agentStatusLog.create({
          data: {
            tenantId,
            userId,
            status,
            pauseReason: pauseReason ?? null,
            startedAt: now,
          },
        })
      }
      await this.prisma.agentPresence.update({
        where: { id: existing.id },
        data: {
          status,
          pauseReason: status === AgentPresenceStatus.PAUSE ? pauseReason ?? null : null,
          since: existing.status === status ? existing.since : now,
        },
      })
    } else {
      await this.prisma.agentPresence.create({
        data: {
          tenantId,
          userId,
          status,
          pauseReason: pauseReason ?? null,
          since: now,
        },
      })
      await this.prisma.agentStatusLog.create({
        data: { tenantId, userId, status, pauseReason: pauseReason ?? null, startedAt: now },
      })
    }
    this.queueEvents.notifyPresence(tenantId, { userId, status })
  }

  async savePrefs(tenantId: string, agentUserId: string, prefs: ConfirmationPrefs) {
    const m = await this.getMembership(tenantId, agentUserId)
    const { boutiqueIds: _ignored, ...clean } = prefs
    void _ignored
    if (this.stores && clean.boutiqueId) {
      this.stores.assert(await this.stores.scopeFor({ tenantId, userId: agentUserId, role: m.role }), clean.boutiqueId)
    }
    await this.prisma.membership.update({
      where: { userId_tenantId: { userId: agentUserId, tenantId } },
      data: { confirmationPrefs: clean as Prisma.InputJsonValue },
    })
    return this.sessionState(tenantId, agentUserId)
  }

  /**
   * Compteurs file d’appels (agent-scoped pour today/session).
   * - traitées (processed*) = toute ConfirmationAttempt non annulée (confirmée, rappel, no_answer, annulée…).
   * - confirmées (confirmed*) ⊆ traitées = agent confirmed the client (CONFIRMED / Attente colis / Attente stock / scheduled). POSTPONED is out.
   */
  async stats(
    tenantId: string,
    agentUserId: string,
    prefs?: ConfirmationPrefs,
    reuse?: {
      membership?: Awaited<ReturnType<ConfirmationService['getMembership']>>
      session?: Awaited<ReturnType<ConfirmationService['activeSession']>> | null
      settings?: TenantConfirmationSettingsDto
      skipSweep?: boolean
    },
  ) {
    const p = prefs ?? (await this.getPrefsCached(tenantId, agentUserId))
    const membership = reuse?.membership ?? (await this.getMembership(tenantId, agentUserId))
    const session =
      reuse && 'session' in reuse ? reuse.session : await this.activeSession(tenantId, agentUserId)

    const dayStart = new Date()
    dayStart.setHours(0, 0, 0, 0)
    const now = new Date()
    const hourAhead = new Date(now.getTime() + 60 * 60 * 1000)

    const storeCond = p.boutiqueIds
      ? p.boutiqueIds.length
        ? Prisma.sql`AND o."boutiqueId" IN (${Prisma.join(p.boutiqueIds)})`
        : Prisma.sql`AND FALSE`
      : p.boutiqueId
        ? Prisma.sql`AND o."boutiqueId" = ${p.boutiqueId}`
        : Prisma.empty

    // Agents must not learn queue size — skip the eligible count for them.
    const hideQueueSize = membership.role === MembershipRole.AGENT
    // waiting (locks+count) ∥ one aggregate for today/callback scalars — no N+1 / duplicate session.
    const [waiting, agg] = await Promise.all([
      hideQueueSize
        ? Promise.resolve(null as number | null)
        : this.countEligible(tenantId, agentUserId, p, {
            skipSweep: reuse?.skipSweep ?? false,
            settings: reuse?.settings,
          }),
      this.prisma.$queryRaw<
        Array<{
          processedToday: number
          confirmedToday: number
          connectedStores: number
          nextCallbackAt: Date | null
          nextCallbackRef: string | null
          callbacksOverdue: number
          callbacksDueNextHour: number
        }>
      >`
        SELECT
          (
            SELECT COUNT(*)::int FROM "ConfirmationAttempt"
            WHERE "tenantId" = ${tenantId}
              AND "agentUserId" = ${agentUserId}
              AND "undoneAt" IS NULL
              AND "createdAt" >= ${dayStart}
          ) AS "processedToday",
          (
            SELECT COUNT(*)::int FROM "ConfirmationAttempt"
            WHERE "tenantId" = ${tenantId}
              AND "agentUserId" = ${agentUserId}
              AND "undoneAt" IS NULL
              AND outcome = 'confirmed'
              AND ("nextStatus" IS NULL OR "nextStatus" <> 'POSTPONED'::"OrderStatus")
              AND "createdAt" >= ${dayStart}
          ) AS "confirmedToday",
          (
            SELECT COUNT(*)::int FROM "AppConnection"
            WHERE "tenantId" = ${tenantId} AND status = 'CONNECTED'
          ) AS "connectedStores",
          (
            SELECT o."callbackAt" FROM "Order" o
            WHERE o."tenantId" = ${tenantId}
              AND o."isCod" = true
              AND o."unreachableAt" IS NULL
              AND o."callbackAt" IS NOT NULL
              AND o."callbackAt" > ${now}
              AND o.status IN ('PENDING'::"OrderStatus", 'POSTPONED'::"OrderStatus")
              AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['import_cancelled']::text[])
              ${storeCond}
            ORDER BY o."callbackAt" ASC
            LIMIT 1
          ) AS "nextCallbackAt",
          (
            SELECT o."externalNumber" FROM "Order" o
            WHERE o."tenantId" = ${tenantId}
              AND o."isCod" = true
              AND o."unreachableAt" IS NULL
              AND o."callbackAt" IS NOT NULL
              AND o."callbackAt" > ${now}
              AND o.status IN ('PENDING'::"OrderStatus", 'POSTPONED'::"OrderStatus")
              AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['import_cancelled']::text[])
              ${storeCond}
            ORDER BY o."callbackAt" ASC
            LIMIT 1
          ) AS "nextCallbackRef",
          (
            SELECT COUNT(*)::int FROM "Order" o
            WHERE o."tenantId" = ${tenantId}
              AND o."isCod" = true
              AND (
                o."callbackAt" IS NULL AND o.status = 'POSTPONED'::"OrderStatus"
                OR (o."callbackAt" IS NOT NULL AND o."callbackAt" <= ${now}
                    AND o.status IN ('PENDING'::"OrderStatus", 'POSTPONED'::"OrderStatus"))
              )
              AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['import_cancelled']::text[])
              ${storeCond}
          ) AS "callbacksOverdue",
          (
            SELECT COUNT(*)::int FROM "Order" o
            WHERE o."tenantId" = ${tenantId}
              AND o."isCod" = true
              AND o."unreachableAt" IS NULL
              AND o."callbackAt" IS NOT NULL
              AND o."callbackAt" > ${now}
              AND o."callbackAt" <= ${hourAhead}
              AND o.status IN ('PENDING'::"OrderStatus", 'POSTPONED'::"OrderStatus")
              AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['import_cancelled']::text[])
              ${storeCond}
          ) AS "callbacksDueNextHour"
      `,
    ])
    const row = agg[0] ?? {
      processedToday: 0,
      confirmedToday: 0,
      connectedStores: 0,
      nextCallbackAt: null,
      nextCallbackRef: null,
      callbacksOverdue: 0,
      callbacksDueNextHour: 0,
    }

    return {
      ...(hideQueueSize || waiting == null ? {} : { waiting }),
      /** Toutes les tentatives agent aujourd’hui (tous outcomes). */
      processedToday: Number(row.processedToday) || 0,
      /** Outcomes confirmed aujourd’hui (⊆ processedToday). */
      confirmedToday: Number(row.confirmedToday) || 0,
      /** Tentatives de la session active (compteur session). */
      processedInSession: session?.processedCount ?? 0,
      /** Confirmées de la session (⊆ processedInSession). */
      confirmedInSession: session?.confirmedCount ?? 0,
      hasConnectedStore: (Number(row.connectedStores) || 0) > 0,
      nextCallbackAt: row.nextCallbackAt ? new Date(row.nextCallbackAt).toISOString() : null,
      nextCallbackRef: row.nextCallbackRef ? String(row.nextCallbackRef) : null,
      callbacksOverdue: Number(row.callbacksOverdue) || 0,
      callbacksDueNextHour: Number(row.callbacksDueNextHour) || 0,
    }
  }

  /**
   * Sidebar confirmation badge for the current agent:
   * dueNow (claimable) · scheduledLater · blocked (needsReview / live lock).
   * AGENT role: never expose queue size (zeros, no DB count).
   */
  async navBadge(
    tenantId: string,
    agentUserId: string,
    opts?: { membershipRole?: MembershipRole | null },
  ) {
    if (opts?.membershipRole === MembershipRole.AGENT) {
      return {
        dueNow: 0,
        scheduledLater: 0,
        blocked: 0,
        nextCallbackAt: null,
        nextCallbackRef: null,
        hidden: true as const,
      }
    }
    const key = `${tenantId}:${agentUserId}`
    const hit = this.navBadgeCache.get(key)
    const version = ordersVersion(tenantId)
    if (hit && hit.version === version && Date.now() - hit.at < ConfirmationService.NAV_BADGE_TTL_MS) return hit.value

    // Budget exactly 1: prefs/settings from memory only (same 15 s window as the badge).
    // Never session/settings/prefs round-trips on this path — claim/queue warm those caches.
    const prefs = this.peekPrefsCached(tenantId, agentUserId) ?? ({} as ConfirmationPrefs)
    const settings =
      this.peekSettingsCached(tenantId) ??
      ({
        ...DEFAULT_CONFIRMATION_SETTINGS,
        statusSlaHours: effectiveStatusSlaHours({}),
        callOutcomeRules: defaultCallOutcomeRules(),
        callOutcomeDefaults: defaultCallOutcomeRules(),
        relancePlan: defaultRelancePlan(),
      } as Awaited<ReturnType<ConfirmationService['getSettings']>>)

    const value = await this.claim.aggregateNavBadge({
      tenantId,
      agentUserId,
      prefs,
      settings,
    })
    this.navBadgeCache.set(key, { at: Date.now(), version, value })
    return value
  }

  /** In-memory prefs within the nav-badge TTL — null if cold (no DB). */
  private peekPrefsCached(tenantId: string, agentUserId: string): ConfirmationPrefs | null {
    if (!this.cachesEnabled()) return null
    const hit = this.prefsCache.get(`${tenantId}:${agentUserId}`)
    if (!hit || Date.now() - hit.at >= ConfirmationService.NAV_BADGE_TTL_MS) return null
    return hit.value
  }

  /** In-memory settings within the nav-badge TTL — null if cold (no DB). */
  private peekSettingsCached(tenantId: string): Awaited<ReturnType<ConfirmationService['getSettings']>> | null {
    if (!this.cachesEnabled()) return null
    const hit = this.settingsCache.get(tenantId)
    if (!hit || Date.now() - hit.at >= ConfirmationService.NAV_BADGE_TTL_MS) return null
    return hit.value
  }

  /** After skip: same as next but never re-claims `excludeOrderId` on this call. */
  private async nextAfterSkip(
    tenantId: string,
    agentUserId: string,
    excludeOrderId?: string,
  ) {
    return this.next(tenantId, agentUserId, { excludeOrderId })
  }

  /** confirmation.view_assigned without confirmation.view: only orders assigned to this member. */
  private async confirmationAssignedOnly(tenantId: string, userId: string, role: MembershipRole): Promise<boolean> {
    if (role === MembershipRole.OWNER || role === MembershipRole.TENANT_ADMIN) return false
    const rows = await this.prisma.workTeamMember.findMany({
      where: { userId, team: { tenantId } },
      select: { team: { select: { permissions: true } } },
    })
    const perms = new Set(rows.flatMap((row) => sanitizePermissionKeys(row.team.permissions)))
    return perms.has('confirmation.view_assigned') && !perms.has('confirmation.view')
  }

  private searchScope(assignedOnly: boolean, agentUserId: string, boutiqueIds?: string[]): Prisma.OrderWhereInput {
    return {
      ...(assignedOnly ? { assignedUserId: agentUserId } : {}),
      ...(boutiqueIds ? { boutiqueId: { in: boutiqueIds } } : {}),
    }
  }

  /**
   * Call-screen search: phone (normalized), customer name, order number.
   * All statuses, last 90 days. Assigned-only agents only see their orders.
   */
  async searchOrders(
    tenantId: string,
    agentUserId: string,
    role: MembershipRole,
    raw: string,
    boutiqueIds?: string[],
  ) {
    const q = raw.trim()
    if (q.length < 2) return { items: [] as const }
    const assignedOnly = await this.confirmationAssignedOnly(tenantId, agentUserId, role)
    const scope = this.searchScope(assignedOnly, agentUserId, boutiqueIds)
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
    const digits = phoneSearchDigits(q)
    const phoneNorm = digits.length >= 6 ? phoneNormalizedOf(q) : null
    const ref = q.replace(/^#/, '')
    const or: Prisma.OrderWhereInput[] = [
      { customerName: { contains: q, mode: 'insensitive' } },
      { externalNumber: { contains: ref, mode: 'insensitive' } },
    ]
    if (ref.length >= 6 && !/\s/.test(ref)) or.push({ id: { startsWith: ref } })
    if (phoneNorm) or.push({ phoneNormalized: phoneNorm })
    else if (digits.length >= 3) or.push({ phoneNormalized: { contains: digits } }, { customerPhone: { contains: digits } })
    const rows = await this.prisma.order.findMany({
      where: {
        tenantId,
        createdAt: { gte: since },
        ...scope,
        OR: or,
      },
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: {
        id: true,
        externalNumber: true,
        customerName: true,
        customerPhone: true,
        phoneNormalized: true,
        status: true,
        createdAt: true,
        total: true,
        currency: true,
      },
    })
    const phones = [...new Set(rows.map((r) => r.phoneNormalized).filter((p): p is string => Boolean(p)))]
    const historyRows = phones.length
      ? await this.prisma.order.findMany({
          where: { tenantId, phoneNormalized: { in: phones }, ...scope },
          select: { phoneNormalized: true, status: true },
        })
      : []
    const history = new Map<string, { orders: number; delivered: number; refused: number }>()
    for (const row of historyRows) {
      const key = row.phoneNormalized!
      const cur = history.get(key) ?? { orders: 0, delivered: 0, refused: 0 }
      cur.orders += 1
      if (row.status === OrderStatus.DELIVERED || row.status === OrderStatus.PAID) cur.delivered += 1
      if (row.status === OrderStatus.CANCELLED) cur.refused += 1
      history.set(key, cur)
    }
    return {
      items: rows.map((row) => ({
        id: row.id,
        externalNumber: row.externalNumber,
        customerName: row.customerName,
        customerPhone: row.customerPhone,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        total: Number(row.total),
        currency: row.currency,
        history: history.get(row.phoneNormalized ?? '') ?? { orders: 1, delivered: 0, refused: 0 },
      })),
    }
  }

  /**
   * Full confirmation card for a searched order. Same payload as the call screen.
   * Does not claim a lock — used to prefetch the highlighted search result.
   */
  async searchOrderCard(
    tenantId: string,
    agentUserId: string,
    role: MembershipRole,
    orderId: string,
    boutiqueIds?: string[],
  ) {
    const t0 = Date.now()
    const [session, assignedOnly, settings] = await Promise.all([
      this.requireActiveSession(tenantId, agentUserId),
      this.confirmationAssignedOnly(tenantId, agentUserId, role),
      this.getSettingsCached(tenantId),
    ])
    if (session.pausedAt) throw new BadRequestException(apiMessage('confirmation.sessionPausedBeforeCall'))
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId, ...this.searchScope(assignedOnly, agentUserId, boutiqueIds) },
      select: { id: true },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    const card = await this.orderCard(tenantId, order.id, agentUserId, settings, { allowAnyStatus: true })
    const elapsedMs = this.logSearchOpenBudget('card', t0)
    return { order: card.order, elapsedMs }
  }

  /**
   * Open a searched order as an inbound call.
   * Does not release the agent's queued CURRENT lock: it is parked as PREFETCH and restored by returnFromSearch.
   * Another agent's live lock → read-only card, queue lock untouched.
   */
  async openSearchedOrder(
    tenantId: string,
    agentUserId: string,
    role: MembershipRole,
    orderId: string,
    opts?: { boutiqueIds?: string[]; parkedOrderId?: string },
  ) {
    const t0 = Date.now()
    const now = new Date()
    const parkedOrderId = opts?.parkedOrderId?.trim() || ''
    const session = await this.requireActiveSession(tenantId, agentUserId)
    await this.claim.adoptAgentLocks(agentUserId, session.id, tenantId)
    const [assignedOnly, settings, held, parkedLock, current] = await Promise.all([
      this.confirmationAssignedOnly(tenantId, agentUserId, role),
      this.getSettingsCached(tenantId),
      this.prisma.confirmationLock.findUnique({ where: { orderId } }),
      parkedOrderId
        ? this.prisma.confirmationLock.findFirst({
            where: { tenantId, agentUserId, orderId: parkedOrderId, expiresAt: { gt: now } },
            select: { orderId: true },
          })
        : Promise.resolve(null),
      this.prisma.confirmationLock.findFirst({
        where: { tenantId, agentUserId, kind: ConfirmationLockKind.CURRENT, expiresAt: { gt: now } },
        select: { orderId: true },
      }),
    ])
    if (session.pausedAt) throw new BadRequestException(apiMessage('confirmation.sessionPausedBeforeCall'))
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId, ...this.searchScope(assignedOnly, agentUserId, opts?.boutiqueIds) },
      select: {
        id: true,
        customerPhone: true,
        status: true,
        callbackAt: true,
        unreachableAt: true,
        needsReviewAt: true,
        deliveryNotBefore: true,
        scheduleReleasedAt: true,
        recallBeforeShip: true,
      },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    const lockedByOther = Boolean(held && held.expiresAt > now && held.agentUserId !== agentUserId)
    const workable = isStillInConfirmationStage(order)
    const readOnly = lockedByOther || !workable
    const heldByP =
      lockedByOther && held
        ? this.prisma.user.findUnique({
            where: { id: held.agentUserId },
            select: { fullName: true, email: true },
          })
        : Promise.resolve(null)

    if (readOnly) {
      const cardP = this.orderCard(tenantId, order.id, agentUserId, settings, {
        allowAnyStatus: true,
      })
      // A later read-only hit must not leave the previous inbound order locked.
      if (parkedLock && current && current.orderId !== parkedLock.orderId && current.orderId !== order.id) {
        await this.prisma.confirmationLock.deleteMany({
          where: { tenantId, agentUserId, orderId: current.orderId },
        })
      }
      const [card, user] = await Promise.all([cardP, heldByP])
      const heldBy = user?.fullName?.trim() || user?.email?.split('@')[0] || (lockedByOther ? 'Agent' : null)
      const elapsedMs = this.logSearchOpenBudget('open', t0)
      return { order: card.order, readOnly: true as const, heldBy, parked: Boolean(parkedLock), elapsedMs }
    }

    if (parkedLock && order.id === parkedLock.orderId) {
      const back = await this.returnFromSearch(tenantId, agentUserId)
      if (!back.empty && back.order) {
        const elapsedMs = this.logSearchOpenBudget('open', t0)
        return { order: back.order, readOnly: false as const, heldBy: null, parked: false as const, elapsedMs }
      }
    }
    if (current?.orderId === order.id) {
      await this.prepareSearchedOrderForCall(tenantId, agentUserId, order)
      const card = await this.orderCard(tenantId, order.id, agentUserId, settings)
      const elapsedMs = this.logSearchOpenBudget('open', t0)
      return { order: card.order, readOnly: false as const, heldBy: null, parked: Boolean(parkedLock), elapsedMs }
    }
    await this.prisma.$transaction(async (tx) => {
      if (parkedLock) {
        // Already on an inbound call: keep the queued order parked, drop the previous inbound lock.
        if (current && current.orderId !== parkedLock.orderId) {
          await tx.confirmationLock.deleteMany({
            where: { tenantId, agentUserId, orderId: current.orderId },
          })
        }
        await tx.$executeRawUnsafe(
          `UPDATE "ConfirmationLock" SET kind = 'PREFETCH'::"ConfirmationLockKind", "expiresAt" = NOW() + ($2::int * INTERVAL '1 millisecond') WHERE "orderId" = $1 AND "agentUserId" = $3`,
          parkedLock.orderId,
          PREFETCH_TTL_MS,
          agentUserId,
        )
      } else {
        // Park the queued order (and drop the old N+1) so the queue is not consumed.
        await tx.confirmationLock.deleteMany({
          where: { tenantId, agentUserId, kind: ConfirmationLockKind.PREFETCH },
        })
        if (current) {
          await tx.$executeRawUnsafe(
            `UPDATE "ConfirmationLock" SET kind = 'PREFETCH'::"ConfirmationLockKind", "expiresAt" = NOW() + ($2::int * INTERVAL '1 millisecond') WHERE "orderId" = $1 AND "agentUserId" = $3`,
            current.orderId,
            PREFETCH_TTL_MS,
            agentUserId,
          )
        }
      }
      const phone = normalizeTnPhone(order.customerPhone)
      if (phone) {
        const gotPhone = await atomicUpsertPhoneLock(tx, {
          tenantId,
          phoneNormalized: phone,
          agentUserId,
          sessionId: session.id,
          ttlMs: LOCK_TTL_MS,
        })
        if (!gotPhone) {
          throw new ConflictException(takenByMessage(await readLockHolder(tx, order.id)))
        }
      }
      const locked = await atomicUpsertOrderLock(tx, {
        orderId: order.id,
        tenantId,
        agentUserId,
        sessionId: session.id,
        kind: ConfirmationLockKind.CURRENT,
        phoneNormalized: phone,
        ttlMs: LOCK_TTL_MS,
      })
      if (!locked) {
        throw new ConflictException(takenByMessage(await readLockHolder(tx, order.id)))
      }
    })
    await this.prepareSearchedOrderForCall(tenantId, agentUserId, order)
    const card = await this.orderCard(tenantId, order.id, agentUserId, settings)
    const elapsedMs = this.logSearchOpenBudget('open', t0)
    return { order: card.order, readOnly: false as const, heldBy: null, parked: Boolean(parkedLock || current), elapsedMs }
  }

  /**
   * While the agent handles a searched confirmation-stage order, drop the future
   * callback / retry. UNREACHABLE is reopened to PENDING so any outcome can apply.
   */
  private async prepareSearchedOrderForCall(
    tenantId: string,
    agentUserId: string,
    order: {
      id: string
      status: OrderStatus
      callbackAt: Date | null
      unreachableAt: Date | null
    },
  ) {
    if (order.status === OrderStatus.UNREACHABLE) {
      await this.transitions.transition(order.id, OrderStatus.PENDING, {
        tenantId,
        actorUserId: agentUserId,
        reason: storedReason('callOutcome', { outcome: 'reopen' }).reason,
        source: 'queue',
        orderPatch: { callbackAt: null, unreachableAt: null },
      })
      return
    }
    if (order.callbackAt) {
      await this.prisma.order.updateMany({
        where: {
          id: order.id,
          tenantId,
          status: { in: [OrderStatus.PENDING, OrderStatus.POSTPONED] },
        },
        data: { callbackAt: null },
      })
    }
  }

  /** Leave the inbound call and give the agent back the queued order that was parked. */
  async returnFromSearch(tenantId: string, agentUserId: string) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    const now = new Date()
    const [current, parked] = await Promise.all([
      this.prisma.confirmationLock.findFirst({
        where: { tenantId, agentUserId, kind: ConfirmationLockKind.CURRENT, expiresAt: { gt: now } },
        select: { orderId: true },
      }),
      this.prisma.confirmationLock.findFirst({
        where: { tenantId, agentUserId, kind: ConfirmationLockKind.PREFETCH, expiresAt: { gt: now } },
        select: { orderId: true },
      }),
    ])
    if (parked && current && current.orderId !== parked.orderId) {
      await this.prisma.$transaction([
        this.prisma.confirmationLock.deleteMany({ where: { tenantId, orderId: current.orderId, agentUserId } }),
        this.prisma.$executeRawUnsafe(
          `UPDATE "ConfirmationLock"
           SET kind = 'CURRENT'::"ConfirmationLockKind",
               "sessionId" = $2,
               "expiresAt" = NOW() + ($3::int * INTERVAL '1 millisecond')
           WHERE "orderId" = $1 AND "agentUserId" = $4`,
          parked.orderId,
          session.id,
          LOCK_TTL_MS,
          agentUserId,
        ),
      ])
    } else if (parked && !current) {
      await this.prisma.$executeRawUnsafe(
        `UPDATE "ConfirmationLock"
         SET kind = 'CURRENT'::"ConfirmationLockKind",
             "sessionId" = $2,
             "expiresAt" = NOW() + ($3::int * INTERVAL '1 millisecond')
         WHERE "orderId" = $1 AND "agentUserId" = $4`,
        parked.orderId,
        session.id,
        LOCK_TTL_MS,
        agentUserId,
      )
    }
    return this.next(tenantId, agentUserId, { skipPresenceCheck: true })
  }

  async next(
    tenantId: string,
    agentUserId: string,
    opts?: {
      settings?: TenantConfirmationSettingsDto
      /** Après un outcome : présence déjà ONLINE, skip le round-trip. */
      skipPresenceCheck?: boolean
      /** Do not claim this order (skip → next must not bounce back). */
      excludeOrderId?: string
      /** Open this order instead of the next in queue (Commandes « Appeler » / ?order=). */
      orderId?: string
    },
  ) {
    // Target ≤3 DB RTTs: (1) session (2) claim CTE (3) siblings read. Settings/prefs/store cached; presence,
    // sibling locks and the N+1 prefetch stay off the hot path. History + 48 h same-phone ship with the card.
    const timer = new StepTimer('confirmation.next', this.logger)
    // Everything a cold cache needs is asked at once (one round trip of wall time, not four in a row).
    const quiet = <T,>(p: Promise<T>) => {
      p.catch(() => undefined)
      return p
    }
    const sessionP = quiet(this.requireActiveSession(tenantId, agentUserId))
    const settingsP = quiet(opts?.settings ? Promise.resolve(opts.settings) : this.getSettingsCached(tenantId))
    const prefsP = quiet(this.getPrefsCached(tenantId, agentUserId))
    const boutiquesP = quiet(this.boutiquesOf(tenantId))
    const session = await sessionP
    timer.mark('session')
    if (session.pausedAt) {
      throw new BadRequestException(apiMessage('confirmation.sessionPausedBeforeCall'))
    }
    // Presence ONLINE on queue activity (inactive sweep → ONLINE). Parallel with settings
    // so it rarely adds a serial RTT; still awaited so clients/tests see the update.
    // Load gate: skip entirely (session/start already set ONLINE).
    // Presence is not needed for the claim card — fire-and-forget (never serial RTT).
    if (opts?.skipPresenceCheck !== true) {
      void this.setPresence(tenantId, agentUserId, AgentPresenceStatus.ONLINE).catch((err) =>
        this.logger.warn(
          `next presence: ${err instanceof Error ? err.message : String(err)}`,
        ),
      )
    }

    const settings = await settingsP
    timer.mark('settings')
    if (settings.maxPerHour != null && settings.maxPerHour > 0) {
      const hourAgo = new Date(Date.now() - 60 * 60 * 1000)
      const recent = await this.prisma.confirmationAttempt.findMany({
        where: {
          tenantId,
          agentUserId,
          undoneAt: null,
          createdAt: { gte: hourAgo },
        },
        select: { createdAt: true },
        orderBy: { createdAt: 'asc' },
      })
      if (recent.length >= settings.maxPerHour) {
        const freesAt = recent[recent.length - settings.maxPerHour]!.createdAt
        return {
          order: null,
          prefetch: null,
          empty: true as const,
          reason: 'max_per_hour' as const,
          retryAt: new Date(freesAt.getTime() + 60 * 60 * 1000).toISOString(),
        }
      }
    }

    const prefs = await prefsP
    timer.mark('prefs')

    // Retry claim/card: a just-postponed or stale lock must not 400 the agent — drop & reclaim.
    for (let attempt = 0; attempt < 5; attempt++) {
      if (!isWithinCallHours(new Date(), settings)) {
        await this.endSession(tenantId, agentUserId)
        return {
          order: null,
          prefetch: null,
          empty: true as const,
          reason: 'outside_hours' as const,
          nextOpenAt: nextCallWindowOpenAt(new Date(), settings)?.toISOString() ?? null,
        }
      }

      const claimed = opts?.orderId
        ? await this.claim.claimSpecific({
            tenantId,
            agentUserId,
            session,
            orderId: opts.orderId,
          })
        : await this.claim.claimNext({
            tenantId,
            agentUserId,
            session,
            prefs,
            settings,
            sweepExpired: false,
            // Prefetch fills in background inside claimNext — never block first card.
            fillPrefetch: false,
            excludeOrderId: opts?.excludeOrderId,
          })
      timer.mark('claim+siblings')
      if (!claimed.currentOrderId) {
        const empty = await this.emptyQueueResult(tenantId, agentUserId, prefs)
        timer.mark('emptyResult')
        timer.done('empty')
        return empty
      }
      try {
        if (claimed.leanRow?.status) {
          const card = this.leanCardFromClaimRow(claimed.leanRow)
          let siblingIds = claimed.siblingOrderIds ?? []
          const leanLines = Array.isArray(claimed.leanRow.lines_json)
            ? (claimed.leanRow.lines_json as StoredOrderLine[])
            : []
          const cardT0 = Date.now()
          const leanCreatedAt =
            claimed.leanRow.created_at instanceof Date
              ? claimed.leanRow.created_at
              : new Date(claimed.leanRow.created_at ?? Date.now())
          if (!siblingIds.length) {
            const phoneNorm = phoneNormalizedOf(claimed.leanRow.customer_phone)
            const siblingLocks = await this.prisma.confirmationLock.findMany({
              where: {
                tenantId,
                agentUserId,
                kind: ConfirmationLockKind.SIBLING,
                expiresAt: { gt: new Date() },
                ...(phoneNorm ? { phoneNormalized: phoneNorm } : {}),
              },
              select: { orderId: true },
            })
            siblingIds = siblingLocks.map((s) => s.orderId)
          }
          const [undefinedKit, history, recentSamePhone, relatedOrders] = await Promise.all([
            this.hasUndefinedKit(tenantId, leanLines),
            this.sameNumberHistory(tenantId, card.order.id, claimed.leanRow.customer_phone),
            this.recentSamePhone(tenantId, card.order.id, claimed.leanRow.customer_phone),
            this.relatedOrdersPayload(
              tenantId,
              { id: card.order.id, createdAt: leanCreatedAt, lines: leanLines },
              siblingIds,
            ),
          ])
          // Boutique label is no longer shown on the card (one store per workspace).
          // Warm the boutiques cache in the background; never block first paint on it.
          void boutiquesP
          timer.mark('leanCard')
          this.logCardBudget('lean', cardT0)
          timer.done()
          return {
            ...card,
            order: {
              ...card.order,
              hasUndefinedKit: undefinedKit,
              boutique: null,
              relatedOrders,
              relatedCount: relatedOrders.length,
              ...this.phoneDupPayload(recentSamePhone),
              history,
            },
            // The N+1 card is fetched separately (GET /confirmation/prefetch) once this one is on screen.
            prefetch: null,
          }
        }
        const card = await this.nextWithPrefetch(
          tenantId,
          agentUserId,
          session.id,
          claimed.currentOrderId,
          settings,
          null,
          { lean: true },
        )
        timer.mark('card')
        timer.done('fallback')
        return card
      } catch (err) {
        if (!(err instanceof BadRequestException)) throw err
        await this.prisma.confirmationLock.deleteMany({ where: { orderId: claimed.currentOrderId } })
      }
    }
    return this.emptyQueueResult(tenantId, agentUserId, prefs)
  }

  private leanCardFromClaimRow(row: {
    id: string
    customer_phone: string
    external_number?: string | null
    status?: string
    customer_name?: string | null
    customer_phone2?: string | null
    shipping_address?: string | null
    shipping_gov?: string | null
    shipping_city?: string | null
    shipping_locality?: string | null
    shipping_landmark?: string | null
    shipping_zip?: string | null
    customer_address_raw?: string | null
    shipping_notes?: string | null
    delivery_note?: string | null
    internal_note?: string | null
    currency?: string | null
    is_cod?: boolean | null
    shipping_fee?: number | null
    total_amount?: number
    lines_json?: unknown
    tags?: string[] | null
    created_at?: Date | string
    updated_at?: Date | string
    attempt_count?: number | null
    recall_count?: number | null
    source?: string | null
    callback_at?: Date | string | null
    delivery_not_before?: string | null
    schedule_released_at?: Date | string | null
    recall_before_ship?: boolean | null
    is_lead?: boolean | null
    lead_campaign?: string | null
  }) {
    const lines = Array.isArray(row.lines_json) ? (row.lines_json as StoredOrderLine[]) : []
    const subtotal = lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitPrice), 0)
    const shippingFee = Number(row.shipping_fee ?? 0)
    const cardTotal =
      row.total_amount != null && Number.isFinite(Number(row.total_amount))
        ? Math.round(Number(row.total_amount) * 1000) / 1000
        : Math.round((subtotal + shippingFee) * 1000) / 1000
    const discountPcts = effectiveLineDiscountPcts(lines, { total: cardTotal, shippingFee })
    const raw = row as Record<string, unknown>
    const createdRaw = raw.created_at ?? raw.createdAt
    const updatedRaw = raw.updated_at ?? raw.updatedAt
    const createdAt =
      createdRaw instanceof Date
        ? createdRaw
        : new Date((createdRaw as string | number | undefined) ?? Date.now())
    const updatedAt =
      updatedRaw instanceof Date
        ? updatedRaw
        : updatedRaw != null
          ? new Date(updatedRaw as string | number)
          : null
    return {
      empty: false as const,
      order: {
        id: row.id,
        externalNumber: row.external_number ?? null,
        status: row.status,
        source: row.source ?? null,
        isLead: row.is_lead === true,
        leadCampaign: row.lead_campaign ?? null,
        connection: null,
        boutique: null,
        createdAt: createdAt.toISOString(),
        // Never invent updatedAt — clients use it for OCC. Missing → omit (no OCC).
        updatedAt: updatedAt && Number.isFinite(updatedAt.getTime()) ? updatedAt.toISOString() : undefined,
        attemptCount: row.attempt_count ?? 0,
        recallCount: row.recall_count ?? 0,
        maxAttempts: 5,
        maxRecalls: 5,
        needsReviewAt: null,
        callbackAt: row.callback_at
          ? new Date(row.callback_at).toISOString()
          : null,
        deliveryNotBefore: row.delivery_not_before ?? null,
        recallTask: isRecallTask({
          status: row.status ?? '',
          callbackAt: row.callback_at ? new Date(row.callback_at) : null,
          deliveryNotBefore: row.delivery_not_before ? new Date(`${row.delivery_not_before}T00:00:00Z`) : null,
          scheduleReleasedAt: row.schedule_released_at ? new Date(row.schedule_released_at) : null,
          recallBeforeShip: row.recall_before_ship === true,
        }),
        externalChangedAt: null,
        attempts: [],
        slaBreach: false,
        customerName: row.customer_name ?? null,
        phone: formatTnPhoneDisplay(row.customer_phone),
        phoneE164: row.customer_phone,
        phone2: row.customer_phone2 ? formatTnPhoneDisplay(row.customer_phone2) : null,
        phone2E164: row.customer_phone2 ?? null,
        shippingAddress: row.shipping_address ?? null,
        shippingGov: row.shipping_gov ?? null,
        shippingCity: row.shipping_city ?? null,
        shippingLocality: row.shipping_locality ?? null,
        shippingLandmark: row.shipping_landmark ?? null,
        shippingZip: row.shipping_zip ?? null,
        customerAddressRaw: row.customer_address_raw ?? null,
        shippingNotes: row.shipping_notes ?? null,
        deliveryNote:
          row.delivery_note?.trim() || row.shipping_notes?.trim() || null,
        internalNote: row.internal_note ?? null,
        packageOpen: null,
        promoCode: null,
        currency: row.currency ?? 'TND',
        isCod: row.is_cod !== false,
        discountLabel: orderDiscountLabel(lines),
        lines: lines.map((l, i) => ({
          title: displayProductTitle(l.catalogTitle || l.title, l.variantTitle),
          variantTitle: l.variantTitle ?? null,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
          imageUrl: l.catalogImageUrl || l.imageUrl || null,
          lineTotal: Number(l.quantity) * Number(l.unitPrice),
          discountPct: discountPcts[i] ?? 0,
          discountAmount: lineDiscountAmount(l, discountPcts[i] ?? 0),
          variantId: l.variantId ?? null,
          productId: l.productId ?? null,
          mappingStatus: l.mappingStatus ?? (l.variantId ? 'MAPPED' : 'UNMAPPED'),
          lineType: l.lineType ?? 'PRODUCT',
            ...(l.source ? { source: l.source } : {}),
          ...(Number(l.unitsPerItem) > 1 ? { unitsPerItem: Number(l.unitsPerItem), channelQuantity: Number(l.channelQuantity) || undefined } : {}),
          ...(l.isBundle
            ? { isBundle: true as const, bundleComponents: l.bundleComponents ?? [] }
            : {}),
        })),
        subtotal,
        shippingFee,
        shippingFeeEdited: (row.tags ?? []).includes(SHIPPING_EDITED_TAG),
        total: cardTotal,
        relatedOrders: [],
        relatedCount: 0,
        probableDuplicate: false,
        phoneOrdersIn48h: { count: 1, others: [] },
        history: {
          ready: false,
          count: 0,
          delivered: 0,
          returned: 0,
          refused: 0,
          lastCallAt: null,
          returnRate: 0,
          highRisk: false,
          items: [],
        },
      },
      prefetch: null,
    }
  }

  private readonly boutiqueCache = new Map<string, { at: number; byId: Map<string, { id: string; name: string; logo: string | null; confirmationScript: string | null }> }>()

  /** The workspace's stores (name, logo, call script), cached a minute: the first card never waits for them. */
  private async boutiquesOf(tenantId: string) {
    const hit = this.boutiqueCache.get(tenantId)
    if (hit && Date.now() - hit.at < 60_000) return hit.byId
    const rows = await this.prisma.boutique.findMany({
      where: { tenantId },
      select: { id: true, name: true, logo: true, confirmationScript: true },
    })
    const byId = new Map(rows.map((r) => [r.id, r]))
    this.boutiqueCache.set(tenantId, { at: Date.now(), byId })
    return byId
  }

  /**
   * The order after the current one (N+1), reserved for this agent and returned as a full card so the app can show it
   * the instant the current one is done. Called by the app while the agent works; `order: null` when none is available.
   */
  async prefetchCard(tenantId: string, agentUserId: string) {
    const timer = new StepTimer('confirmation.prefetch', this.logger)
    const session = await this.requireActiveSession(tenantId, agentUserId)
    if (session.pausedAt) return { order: null }
    const [settings, prefs] = await Promise.all([this.getSettingsCached(tenantId), this.getPrefsCached(tenantId, agentUserId)])
    timer.mark('settings')
    const id = await this.claim.ensurePrefetch({ tenantId, agentUserId, session, prefs, settings })
    timer.mark('reserve')
    if (!id) {
      timer.done('none')
      return { order: null }
    }
    try {
      const cardT0 = Date.now()
      const card = await this.orderCard(tenantId, id, agentUserId, settings)
      timer.mark('card')
      this.logCardBudget('prefetch', cardT0)
      timer.done()
      return { order: card.empty ? null : card.order }
    } catch (err) {
      if (!(err instanceof BadRequestException)) throw err
      await this.prisma.confirmationLock.deleteMany({ where: { orderId: id } })
      return { order: null }
    }
  }

  /**
   * Current card + optional prefetched N+1 card (built in parallel).
   * Pass `knownPrefetchId` (including null) when claim already resolved it;
   * omit the 6th arg to look up the PREFETCH lock.
   */
  private async nextWithPrefetch(
    tenantId: string,
    agentUserId: string,
    sessionId: string,
    currentOrderId: string,
    settings: TenantConfirmationSettingsDto,
    knownPrefetchId?: string | null,
    opts?: { lean?: boolean },
  ) {
    let prefetchId: string | null
    if (arguments.length >= 6) {
      prefetchId = knownPrefetchId ?? null
    } else {
      const pref = await this.prisma.confirmationLock.findFirst({
        where: {
          agentUserId,
          kind: ConfirmationLockKind.PREFETCH,
          expiresAt: { gt: new Date() },
        },
        select: { orderId: true },
      })
      prefetchId = pref?.orderId ?? null
    }
    const lean = opts?.lean === true
    const [current, prefetchCard] = await Promise.all([
      this.orderCard(tenantId, currentOrderId, agentUserId, settings, { lean }),
      !lean && prefetchId
        ? this.orderCard(tenantId, prefetchId, agentUserId, settings).catch(() => null)
        : Promise.resolve(null),
    ])
    return {
      ...current,
      prefetch: prefetchCard && !prefetchCard.empty ? prefetchCard.order : null,
    }
  }

  /**
   * Rien à attribuer : « held » si des commandes restent éligibles mais pas pour cet agent
   * maintenant (verrou téléphone d’un collègue, règles de dispatch, priorité) — jamais « file vide ».
   */
  private async emptyQueueResult(tenantId: string, agentUserId: string, prefs: ConfirmationPrefs) {
    // Needed for reason=held vs empty (RULES / phone lock). Count after freeze so it
    // does not inflate X-Db-Queries on the successful claim path — only on empty.
    dbTrafficMeter.freezeRequest()
    const membership = await this.getMembership(tenantId, agentUserId)
    const hideQueueSize = membership.role === MembershipRole.AGENT
    const waiting = await this.countEligible(tenantId, agentUserId, prefs)
    if (waiting > 0) {
      this.logger.warn(
        `next: ${waiting} eligible but none claimable (tenant=${tenantId} agent=${agentUserId})`,
      )
    }
    let heldBy: {
      agentName: string
      orderCount: number
      releasesAt: string
    } | null = null
    if (waiting > 0) {
      const locks = await this.prisma.confirmationLock.findMany({
        where: {
          tenantId,
          kind: ConfirmationLockKind.CURRENT,
          expiresAt: { gt: new Date() },
          agentUserId: { not: agentUserId },
        },
        orderBy: { expiresAt: 'asc' },
        take: 20,
        select: { agentUserId: true, expiresAt: true },
      })
      if (locks.length) {
        const byAgent = new Map<string, { count: number; releasesAt: Date }>()
        for (const lock of locks) {
          const cur = byAgent.get(lock.agentUserId)
          if (!cur || lock.expiresAt < cur.releasesAt) {
            byAgent.set(lock.agentUserId, {
              count: (cur?.count ?? 0) + 1,
              releasesAt: lock.expiresAt,
            })
          } else {
            cur.count += 1
          }
        }
        const top = [...byAgent.entries()].sort((a, b) => b[1].count - a[1].count)[0]
        if (top) {
          const user = await this.prisma.user.findUnique({
            where: { id: top[0] },
            select: { fullName: true, email: true },
          })
          heldBy = {
            agentName: user?.fullName?.trim() || user?.email?.split('@')[0] || 'Agent',
            // Agents must not see how many orders a colleague holds.
            orderCount: hideQueueSize ? 0 : top[1].count,
            releasesAt: top[1].releasesAt.toISOString(),
          }
        }
      }
    }
    return {
      order: null,
      prefetch: null,
      empty: true as const,
      reason: waiting > 0 ? ('held' as const) : ('empty' as const),
      ...(hideQueueSize ? {} : { waiting }),
      ...(heldBy ? { heldBy } : {}),
    }
  }

  async heartbeat(tenantId: string, agentUserId: string, currentOrderId?: string) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    await this.touchPresence(tenantId, agentUserId, session)
    const owned = await this.prisma.confirmationLock.findMany({
      where: { tenantId, agentUserId },
    })
    const orderIds = new Set(owned.map((l) => l.orderId))
    if (currentOrderId?.trim()) orderIds.add(currentOrderId.trim())

    const results: HeartbeatLockResult[] = []
    let renewed = 0
    let dropped = false
    for (const orderId of orderIds) {
      const lock = owned.find((l) => l.orderId === orderId) ?? (await this.prisma.confirmationLock.findUnique({ where: { orderId } }))
      if (lock && lock.kind === ConfirmationLockKind.CURRENT && lock.agentUserId === agentUserId) {
        if (await this.dropLockIfOrderNotEligible(lock)) {
          dropped = true
          results.push({ orderId, kind: lock.kind, status: 'lost' })
          this.logger.warn(`lock_lost agent=${agentUserId} order=${orderId} reason=order_not_eligible`)
          continue
        }
      }
      if (!lock) {
        results.push({ orderId, kind: ConfirmationLockKind.CURRENT, status: 'lost' })
        this.logger.warn(`lock_lost agent=${agentUserId} order=${orderId} reason=heartbeat_missing`)
        continue
      }
      const kind = lock.kind
      const ttl = kind === ConfirmationLockKind.PREFETCH ? PREFETCH_TTL_MS : HEARTBEAT_EXTEND_MS
      const result = await renewOrReacquireLock(this.prisma, {
        orderId,
        tenantId,
        agentUserId,
        sessionId: session.id,
        kind,
        phoneNormalized: lock?.phoneNormalized ?? null,
        ttlMs: ttl,
      })
      results.push(result)
      if (result.status === 'renewed' || result.status === 'held') {
        renewed += 1
        if (lock?.phoneNormalized) {
          await atomicUpsertPhoneLock(this.prisma, {
            tenantId,
            phoneNormalized: lock.phoneNormalized,
            agentUserId,
            sessionId: session.id,
            ttlMs: LOCK_TTL_MS,
          })
        }
      } else if (result.status === 'taken') {
        this.logger.warn(
          `lock_taken agent=${agentUserId} order=${orderId} reason=heartbeat by=${result.takenBy ?? 'unknown'}`,
        )
      } else {
        this.logger.warn(`lock_lost agent=${agentUserId} order=${orderId} reason=heartbeat`)
      }
    }
    const current = currentOrderId?.trim()
      ? results.find((r) => r.orderId === currentOrderId.trim())
      : results.find((r) => r.kind === ConfirmationLockKind.CURRENT || r.kind === 'CURRENT')
    return {
      ok: true,
      renewed,
      dropped: dropped || undefined,
      locks: results,
      current: current ?? null,
    }
  }

  /**
   * Call-screen keep-alive: heartbeat + stats + nav-badge in one request.
   * AGENT nav-badge stays hidden (no queue-size query).
   */
  async pulse(
    tenantId: string,
    agentUserId: string,
    currentOrderId?: string,
    membershipRole?: MembershipRole | null,
  ) {
    const heartbeat = await this.heartbeat(tenantId, agentUserId, currentOrderId)
    const [stats, navBadge] = await Promise.all([
      this.stats(tenantId, agentUserId),
      this.navBadge(tenantId, agentUserId, { membershipRole }),
    ])
    return { ...heartbeat, stats, navBadge }
  }

  /** Replay a prior durable outcome (idempotent clientMutationId). */
  private async outcomeReplayResponse(args: {
    tenantId: string
    agentUserId: string
    session: { id: string }
    attemptId: string
    skipNext?: boolean
  }) {
    const attempt = await this.prisma.confirmationAttempt.findUnique({
      where: { id: args.attemptId },
    })
    const undoExpiresAt = attempt?.undoExpiresAt
    const undo =
      attempt && undoExpiresAt && undoExpiresAt > new Date() && !attempt.undoneAt
        ? { attemptId: attempt.id, expiresAt: undoExpiresAt.toISOString() }
        : null
    const settings = await this.getSettings(args.tenantId)
    let next: Awaited<ReturnType<ConfirmationService['next']>>
    try {
      next = await this.next(args.tenantId, args.agentUserId, {
        settings,
        skipPresenceCheck: true,
      })
    } catch {
      next = {
        order: null,
        prefetch: null,
        empty: true as const,
        reason: 'empty' as const,
      }
    }
    return {
      ...next,
      nextOrderId: next.order?.id ?? null,
      prefetchedOrderId: next.prefetch?.id ?? null,
      stockShortages: null,
      undo,
      replayed: true as const,
    }
  }

  async applyOutcome(args: {
    tenantId: string
    agentUserId: string
    outcome: CallOutcome
    reason?: string
    recallPreset?: RecallPreset
    callbackAt?: string
    confirmStatus?: ConfirmStatusTarget
    /** « Confirmer · livrer plus tard »: Confirmée now, released to Préparation on (date − N days). */
    deliverySchedule?: { date: string; recallBeforeShip?: boolean; note?: string }
    /** CURRENT + optional SIBLING ids (multi-order same customer). */
    orderIds?: string[]
    /**
     * When true, still returns next cards after promote (faster promote path).
     * Kept for older clients that preloaded N+1.
     */
    skipNext?: boolean
    /** Idempotency key for this click — retries replay the same attempt. */
    clientMutationId?: string
    /** OCC: Order.updatedAt when the agent loaded the card. */
    expectedUpdatedAt?: string
  }) {
    const t0 = Date.now()
    const session = await this.requireActiveSession(args.tenantId, args.agentUserId)
    if (session.pausedAt) throw new BadRequestException(apiMessage('confirmation.sessionPaused'))

    const mutationId = args.clientMutationId?.trim() || null
    // Idempotency is enforced by unique(clientMutationId); skip a pre-read RTT on the hot path.
    // P2002 / 23505 below replays the durable attempt.

    // CURRENT lock for this agent on the requested order. sessionId is adopted, not required.
    const requestedOrderId = args.orderIds?.[0]
    let lock = await this.prisma.confirmationLock.findFirst({
      where: {
        tenantId: args.tenantId,
        agentUserId: args.agentUserId,
        kind: ConfirmationLockKind.CURRENT,
        ...(requestedOrderId ? { orderId: requestedOrderId } : {}),
      },
      include: { order: true },
    })
    const orderIdForLock = lock?.orderId || requestedOrderId
    let lockConflict: unknown = null
    if (orderIdForLock) {
      try {
        await this.prisma.$transaction((tx) =>
          assertLiveCurrentLock(tx, {
            tenantId: args.tenantId,
            agentUserId: args.agentUserId,
            orderId: orderIdForLock,
            sessionId: session.id,
          }),
        )
        if (!lock) {
          lock = await this.prisma.confirmationLock.findFirst({
            where: {
              tenantId: args.tenantId,
              agentUserId: args.agentUserId,
              kind: ConfirmationLockKind.CURRENT,
              orderId: orderIdForLock,
            },
            include: { order: true },
          })
        }
      } catch (err) {
        lockConflict = err
        lock = null
      }
    }
    if (!lock) {
      // Already processed (lock gone) — durable ack by mutation id or last attempt on order.
      if (mutationId) {
        const byMut = await this.prisma.confirmationAttempt.findFirst({
          where: { tenantId: args.tenantId, clientMutationId: mutationId },
        })
        if (byMut) {
          return this.outcomeReplayResponse({
            tenantId: args.tenantId,
            agentUserId: args.agentUserId,
            session,
            attemptId: byMut.id,
            skipNext: args.skipNext === true,
          })
        }
      }
      const primaryId = args.orderIds?.[0]
      if (primaryId) {
        const existing = await this.prisma.confirmationAttempt.findFirst({
          where: {
            tenantId: args.tenantId,
            orderId: primaryId,
            agentUserId: args.agentUserId,
            undoneAt: null,
          },
          orderBy: { createdAt: 'desc' },
        })
        if (existing) {
          return this.outcomeReplayResponse({
            tenantId: args.tenantId,
            agentUserId: args.agentUserId,
            session,
            attemptId: existing.id,
            skipNext: args.skipNext === true,
          })
        }
      }
      if (lockConflict instanceof ConflictException) throw lockConflict
      const stolen = requestedOrderId
        ? await readLockHolder(this.prisma, requestedOrderId)
        : null
      if (stolen?.live && stolen.agentUserId !== args.agentUserId) {
        throw new ConflictException(takenByMessage(stolen))
      }
      if (!requestedOrderId) {
        const released = await readLatestAgentLockRelease(this.prisma, args.tenantId, args.agentUserId)
        if (released?.orderId) {
          const holder = await readLockHolder(this.prisma, released.orderId)
          if (holder?.live && holder.agentUserId !== args.agentUserId) {
            throw new ConflictException(takenByMessage(holder))
          }
          if (released.actorUserId && released.actorUserId !== args.agentUserId) {
            throw new ConflictException(releasedByMessage(released.actorName || ''))
          }
        }
      }
      throw new ConflictException(apiMessage('confirmation.notLockedByYou'))
    }

    const requestedIds = [...new Set(args.orderIds?.length ? args.orderIds : [lock.orderId])]
    if (!requestedIds.includes(lock.orderId)) requestedIds.unshift(lock.orderId)
    const skippedSiblings: Array<{ id: string; reason: 'cancelled' | 'unlocked' | 'other_phone' }> = []
    let targetIds = await this.lockOutcomeSiblings({
      tenantId: args.tenantId,
      agentUserId: args.agentUserId,
      sessionId: session.id,
      currentOrderId: lock.orderId,
      currentPhone: lock.order?.customerPhone ?? lock.phoneNormalized,
      requestedIds,
      skippedSiblings,
    })

    if (lock.order && lock.order.status === OrderStatus.CONFIRMED && isScheduleHeld(lock.order)) {
      throw new BadRequestException(apiMessage('scheduledDelivery.useRecallOutcome'))
    }

    const handleTimeMs = Math.max(0, Date.now() - lock.createdAt.getTime())
    const settings = await this.getSettingsCached(args.tenantId)
    const now = new Date()
    let outcome = args.outcome
    if (outcome === 'postpone') outcome = 'recall'
    const outcomeRulesForGate =
      settings.callOutcomeRules?.length ? settings.callOutcomeRules : defaultCallOutcomeRules()
    if (!isCallOutcomeEnabled(outcome, outcomeRulesForGate)) {
      throw new BadRequestException(apiMessage('confirmation.outcomeDisabled'))
    }
    const noContactFanOut = isNoContactOutcome(outcome)
    if (noContactFanOut) {
      const extraIds = await this.openUnlockedSamePhoneOrderIds({
        tenantId: args.tenantId,
        currentOrderId: lock.orderId,
        phone: lock.order?.customerPhone ?? lock.phoneNormalized,
        agentUserId: args.agentUserId,
      })
      const missing = extraIds.filter((id) => !targetIds.includes(id))
      if (missing.length) {
        targetIds = await this.lockOutcomeSiblings({
          tenantId: args.tenantId,
          agentUserId: args.agentUserId,
          sessionId: session.id,
          currentOrderId: lock.orderId,
          currentPhone: lock.order?.customerPhone ?? lock.phoneNormalized,
          requestedIds: [...targetIds, ...missing],
          skippedSiblings,
        })
      }
    }
    let phoneAttemptCount: number | null = null
    if (noContactFanOut && targetIds.length) {
      const attemptRows = await this.prisma.order.findMany({
        where: { id: { in: targetIds }, tenantId: args.tenantId },
        select: { attemptCount: true },
      })
      phoneAttemptCount = attemptRows.reduce((max, row) => Math.max(max, row.attemptCount), 0)
    }
    const outcomeLabelFr =
      outcomeRulesForGate.find((row) => row.outcome === outcome)?.label?.replace(/\s*\(.*\)$/, '') ||
      outcome
    const schedule: SchedulePlan | null =
      args.deliverySchedule && outcome === 'confirmed' && (args.confirmStatus ?? 'CONFIRMED') === 'CONFIRMED'
        ? await (await this.scheduledDelivery()).plan({
            tenantId: args.tenantId,
            day: args.deliverySchedule.date,
            recallBeforeShip: args.deliverySchedule.recallBeforeShip !== false,
            now,
            settings,
          })
        : null
    const scheduleNote = args.deliverySchedule?.note?.trim().slice(0, 500) || null

    try {
    // Smart callback spacing ±2 min vs agent's other callbacks
    let spacedCallback = args.callbackAt
    if (outcome === 'recall' || args.confirmStatus === 'POSTPONED') {
      spacedCallback = await this.spreadCallbackForAgent(
        args.tenantId,
        args.agentUserId,
        args.callbackAt,
        settings,
      )
    }

    let stockShortages: Array<{
      variantId: string
      title: string
      sku: string | null
      need: number
      available: number
    }> | null = null

    let primaryAttemptId: string | null = null
    const postCommitJobs: Array<() => Promise<void>> = []
    /** Deferred order+attempt+lock writes — flushed in one interactive TX. */
    const pendingAttemptWrites: Array<{
      orderId: string
      previousStatus: OrderStatus
      previousCallbackAt: Date | null
      previousAttemptCount: number
      previousUnreachableAt: Date | null
      appliedStatus: OrderStatus
      planned: ReturnType<ConfirmationService['planOutcome']>
      stageId: string | null
      total: Prisma.Decimal | null
      shippingGov: string | null
      connectionId: string | null
      source: string | null
      orderPatch: Record<string, unknown>
      expectedUpdatedAt?: string
      /** Server-read Order.updatedAt for lean CTE OCC (avoids ISO card skew). */
      serverUpdatedAt?: Date
      /** When true, status change is applied in the batch TX (no stock transition). */
      leanStatusChange: boolean
    }> = []

    for (const orderId of targetIds) {
      let order =
        orderId === lock.orderId && lock.order?.tenantId === args.tenantId
          ? lock.order
          : await this.prisma.order.findFirst({
              where: { id: orderId, tenantId: args.tenantId },
            })
      if (!order) continue

      if (order.status === OrderStatus.UNREACHABLE) {
        await this.transitions.transition(order.id, OrderStatus.PENDING, {
          tenantId: args.tenantId,
          actorUserId: args.agentUserId,
          reason: storedReason('callOutcome', { outcome: 'reopen' }).reason,
          source: 'queue',
          orderPatch: { callbackAt: null, unreachableAt: null },
        })
        order = await this.prisma.order.findFirst({
          where: { id: orderId, tenantId: args.tenantId },
        })
        if (!order) continue
      }

      if (
        order.status !== OrderStatus.PENDING &&
        order.status !== OrderStatus.POSTPONED
      ) {
        // Already left the queue (e.g. prior success) — drop lock, keep durable ack.
        await this.prisma.confirmationLock.deleteMany({ where: { orderId } })
        if (orderId === lock.orderId && !primaryAttemptId) {
          const priorAttempt = await this.prisma.confirmationAttempt.findFirst({
            where: { orderId, tenantId: args.tenantId, undoneAt: null },
            orderBy: { createdAt: 'desc' },
          })
          if (priorAttempt) primaryAttemptId = priorAttempt.id
        }
        continue
      }

      const planned = this.planOutcome({
        outcome,
        reason: args.reason,
        recallPreset: args.recallPreset,
        callbackAt: spacedCallback,
        confirmStatus: args.confirmStatus,
        orderStatus: order.status,
        attemptCount: phoneAttemptCount ?? order.attemptCount,
        recallCount: order.recallCount ?? 0,
        now,
        settings,
      })
      if (noContactFanOut && order.id !== lock.orderId) {
        planned.reason = storedReason('noContactAppliedSamePhone', { outcome: outcomeLabelFr }).reason
      }

      const orderPatch = {
        callbackAt: planned.callbackAt,
        attemptCount: planned.nextAttemptCount,
        recallCount: planned.nextRecallCount,
        unreachableAt: planned.unreachableAt,
        needsReviewAt: planned.needsReviewAt,
        ...(planned.confirmedAt ? { confirmedAt: planned.confirmedAt } : {}),
        ...(planned.stageId ? { stageId: planned.stageId } : {}),
        ...(schedule && planned.nextStatus === OrderStatus.CONFIRMED
          ? {
              ...schedule.patch,
              ...(scheduleNote
                ? { internalNote: [order.internalNote?.trim(), scheduleNote].filter(Boolean).join('\n') }
                : {}),
            }
          : {}),
      }
      const scheduled = Boolean(schedule) && planned.nextStatus === OrderStatus.CONFIRMED

      let appliedStatus = planned.nextStatus
      const needsStockTransition =
        planned.nextStatus === OrderStatus.CONFIRMED ||
        planned.nextStatus === OrderStatus.AWAITING_STOCK ||
        planned.nextStatus === OrderStatus.CANCELLED

      if (planned.nextStatus !== order.status && needsStockTransition) {
        const tr = await this.prisma.$interactiveTransaction(async (tx) => {
          await assertLiveCurrentLock(tx, {
            tenantId: args.tenantId,
            agentUserId: args.agentUserId,
            orderId: order.id,
            sessionId: session.id,
            allowSibling: order.id !== lock.orderId,
          })
          const moved = await this.transitions.transition(order.id, planned.nextStatus, {
            tenantId: args.tenantId,
            actorUserId: args.agentUserId,
            reason: planned.reason || storedReason('callOutcome', { outcome }).reason,
            source: 'queue',
            orderPatch,
            expectedUpdatedAt: order.id === lock.orderId ? args.expectedUpdatedAt : undefined,
            deferReserve: scheduled,
            ...(planned.nextStatus === OrderStatus.CANCELLED
              ? { cancelReason: parseLeanCancelReason(planned.reason), tx }
              : {}),
          })
          if (planned.nextStatus === OrderStatus.CANCELLED) {
            await this.releaseCancelledBags(args.tenantId, order.id, tx)
          }
          return moved
        })
        appliedStatus = tr.appliedStatus
        if (scheduled && schedule?.releaseDue && appliedStatus === OrderStatus.CONFIRMED) {
          postCommitJobs.push(async () => {
            const svc = await this.scheduledDelivery()
            await svc
              .releaseOrder(args.tenantId, order.id, { userId: args.agentUserId }, 'confirm')
              .catch((err) =>
                this.logger.warn(`scheduled release ${order.id}: ${err instanceof Error ? err.message : String(err)}`),
              )
          })
        }
        if (isCountedAgentConfirmation({ outcome, nextStatus: appliedStatus })) {
          if (appliedStatus !== OrderStatus.CONFIRMED) {
            await this.prisma.order.updateMany({
              where: { id: order.id, tenantId: args.tenantId, confirmedAt: null },
              data: { confirmedAt: now },
            })
          }
          postCommitJobs.push(async () => {
            await this.upsellPoints
              ?.onConfirmed({
                tenantId: args.tenantId,
                orderId: order.id,
                agentUserId: args.agentUserId,
              })
              .catch((err) =>
                this.logger.warn(
                  `upsell points: ${err instanceof Error ? err.message : String(err)}`,
                ),
              )
          })
        }
        if (tr.shortages?.length) {
          stockShortages = tr.shortages
        }
        pendingAttemptWrites.push({
          orderId: order.id,
          previousStatus: order.status,
          previousCallbackAt: order.callbackAt,
          previousAttemptCount: order.attemptCount,
          previousUnreachableAt: order.unreachableAt,
          appliedStatus,
          planned,
          stageId: order.stageId,
          total: order.total,
          shippingGov: order.shippingGov,
          connectionId: order.connectionId,
          source: order.source,
          orderPatch: {},
          leanStatusChange: false,
        })
      } else {
        // POSTPONED / CANCELLED / same-status: batch status+attempt+locks (no stock TX).
        if (args.expectedUpdatedAt && order.id === lock.orderId) {
          const expectedMs = new Date(args.expectedUpdatedAt).getTime()
          const actualMs = order.updatedAt.getTime()
          // Exact match preferred; allow 5ms for ISO round-trip noise only.
          if (!Number.isFinite(expectedMs) || Math.abs(expectedMs - actualMs) > 5) {
            throw new ConflictException(apiMessage('confirmation.orderChangedByOther'))
          }
        }
        // Lean outcomes used to keep the old stageId while status moved (PENDING stage
        // « En attente » + status POSTPONED → Commandes vs Confirmation disagreed).
        let leanStageId = planned.stageId ?? order.stageId
        if (planned.nextStatus !== order.status) {
          leanStageId =
            planned.stageId ??
            (await firstEnabledStageId(this.prisma, args.tenantId, planned.nextStatus)) ??
            order.stageId
        }
        pendingAttemptWrites.push({
          orderId: order.id,
          previousStatus: order.status,
          previousCallbackAt: order.callbackAt,
          previousAttemptCount: order.attemptCount,
          previousUnreachableAt: order.unreachableAt,
          appliedStatus,
          planned,
          stageId: leanStageId,
          total: order.total,
          shippingGov: order.shippingGov,
          connectionId: order.connectionId,
          source: order.source,
          orderPatch: {
            ...orderPatch,
            ...(planned.nextStatus !== order.status ? { status: planned.nextStatus } : {}),
            ...(leanStageId && leanStageId !== order.stageId ? { stageId: leanStageId } : {}),
            ...(planned.nextStatus === OrderStatus.CANCELLED
              ? { cancelReason: parseLeanCancelReason(planned.reason) }
              : {}),
          },
          expectedUpdatedAt: order.id === lock.orderId ? args.expectedUpdatedAt : undefined,
          serverUpdatedAt: order.updatedAt,
          // Same-status outcomes (e.g. no_answer) still use the lean write CTE —
          // interactive updateMany OCC on exact updatedAt is brittle vs ISO cards.
          leanStatusChange: true,
        })
      }

      const contactMade = planned.contactMade
      const oid = order.id
      const who = planned.relanceWho
      postCommitJobs.push(async () => {
        // Plan « Qui rappelle »: same_agent keeps sticky; any/supervisor release to pool.
        if (!contactMade && who !== 'same_agent') {
          await this.assignments?.releaseAfterNoContact(args.tenantId, oid)
        }
        await this.assignments?.assignOnStageEntry(args.tenantId, oid)
      })
    }

    if (pendingAttemptWrites.length === 1 && pendingAttemptWrites[0]!.leanStatusChange) {
      // Single lean outcome: one CTE on the transaction pooler (≤1 DB RTT for writes).
      const w = pendingAttemptWrites[0]!
      const reason =
        w.planned.reason || storedReason('callOutcome', { outcome }).reason
      const undoAt = new Date(Date.now() + UNDO_WINDOW_MS)
      try {
        const rows = await this.prisma.$transaction(async (tx) => {
          await assertLiveCurrentLock(tx, {
            tenantId: args.tenantId,
            agentUserId: args.agentUserId,
            orderId: w.orderId,
            sessionId: session.id,
          })
          return tx.$queryRawUnsafe<Array<{ id: string }>>(
          `
          WITH occ AS (
            UPDATE "Order" o
            SET status = $3::"OrderStatus",
                "stageId" = COALESCE($24::text, o."stageId"),
                "callbackAt" = $4::timestamptz,
                "attemptCount" = $5,
                "recallCount" = $6,
                "unreachableAt" = $7::timestamptz,
                "needsReviewAt" = $8::timestamptz,
                "confirmedAt" = CASE
                  WHEN $15 = 'confirmed'
                    AND $3::text IN ('CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL')
                    AND o."confirmedAt" IS NULL
                  THEN $10::timestamptz
                  ELSE o."confirmedAt"
                END,
                "updatedAt" = NOW()
            WHERE o.id = $1
              AND o."tenantId" = $2
              AND (
                $9::float8 IS NULL
                OR ABS(EXTRACT(EPOCH FROM o."updatedAt") * 1000.0 - $9::float8) < 50.0
              )
            RETURNING o.id
          ),
          hist_close AS (
            UPDATE "OrderStatusHistory" h
            SET "exitedAt" = $10::timestamptz
            FROM occ
            WHERE h."orderId" = occ.id AND h."exitedAt" IS NULL
            RETURNING h.id
          ),
          hist AS (
            INSERT INTO "OrderStatusHistory" (
              id, "orderId", "fromStatus", "toStatus", "actorUserId", reason, "enteredAt", "createdAt"
            )
            SELECT gen_random_uuid()::text, occ.id, $11::"OrderStatus", $3::"OrderStatus",
                   $12, $13, $10::timestamptz, $10::timestamptz
            FROM occ
            RETURNING id
          ),
          attempt AS (
            INSERT INTO "ConfirmationAttempt" (
              id, "orderId", "tenantId", "sessionId", "agentUserId", outcome, reason,
              "contactMade", "previousStatus", "previousCallbackAt", "previousAttemptCount",
              "previousUnreachableAt", "nextStatus", "callbackAt", "handleTimeMs",
              "clientMutationId", "undoExpiresAt", "createdAt"
            )
            SELECT gen_random_uuid()::text, occ.id, $2, $14, $12, $15, $13,
                   $16, $11::"OrderStatus", $17::timestamptz, $18,
                   $19::timestamptz, $3::"OrderStatus", $4::timestamptz, $20,
                   $21, $22::timestamptz, $10::timestamptz
            FROM occ
            RETURNING id
          ),
          del_lock AS (
            DELETE FROM "ConfirmationLock" cl
            USING occ WHERE cl."orderId" = occ.id
            RETURNING cl."orderId"
          ),
          del_phone AS (
            DELETE FROM "ConfirmationPhoneLock" pl
            WHERE pl."tenantId" = $2
              AND pl."phoneNormalized" = $23
              AND pl."agentUserId" = $12
              AND $23 <> ''
            RETURNING pl.id
          ),
          sess AS (
            UPDATE "ConfirmationSession" s
            SET "processedCount" = s."processedCount" + 1,
                "confirmedCount" = s."confirmedCount" + CASE
                  WHEN $15 = 'confirmed' AND $3::text <> 'POSTPONED' THEN 1
                  ELSE 0
                END
            FROM occ
            WHERE s.id = $14
            RETURNING s.id
          )
          SELECT id FROM attempt
          `,
          w.orderId,
          args.tenantId,
          w.appliedStatus,
          w.planned.callbackAt,
          w.planned.nextAttemptCount,
          w.planned.nextRecallCount,
          w.planned.unreachableAt,
          w.planned.needsReviewAt,
          // Bind client OCC as epoch-ms float (Date→timestamptz via $queryRawUnsafe was unreliable).
          w.expectedUpdatedAt ? new Date(w.expectedUpdatedAt).getTime() : null,
          now,
          w.previousStatus,
          args.agentUserId,
          reason,
          session.id,
          outcome,
          w.planned.contactMade,
          w.previousCallbackAt,
          w.previousAttemptCount,
          w.previousUnreachableAt,
          handleTimeMs,
          mutationId,
          undoAt,
          lock.phoneNormalized ?? '',
          w.stageId,
          )
        })
        if (!rows[0]?.id) {
          throw new ConflictException(apiMessage('confirmation.orderChangedByOther'))
        }
        primaryAttemptId = rows[0].id
      } catch (err) {
        if (
          mutationId &&
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          const replay = await this.prisma.confirmationAttempt.findFirst({
            where: { tenantId: args.tenantId, clientMutationId: mutationId },
          })
          if (replay) {
            return this.outcomeReplayResponse({
              tenantId: args.tenantId,
              agentUserId: args.agentUserId,
              session,
              attemptId: replay.id,
              skipNext: args.skipNext === true,
            })
          }
        }
        throw err
      }
    } else if (pendingAttemptWrites.length) {
      try {
        await this.prisma.$interactiveTransaction(
          async (tx) => {
            for (const w of pendingAttemptWrites) {
              await assertLiveCurrentLock(tx, {
                tenantId: args.tenantId,
                agentUserId: args.agentUserId,
                orderId: w.orderId,
                sessionId: session.id,
                allowSibling: w.orderId !== lock.orderId,
              })
            }
            let primaryConfirmed = false
            for (const w of pendingAttemptWrites) {
              if (Object.keys(w.orderPatch).length > 0) {
                const patched = await tx.order.updateMany({
                  where: {
                    id: w.orderId,
                    ...(w.expectedUpdatedAt
                      ? { updatedAt: new Date(w.expectedUpdatedAt) }
                      : {}),
                  },
                  data: w.orderPatch as Prisma.OrderUpdateManyMutationInput,
                })
                if (w.expectedUpdatedAt && patched.count === 0) {
                  throw new ConflictException(apiMessage('confirmation.orderChangedByOther'))
                }
              }
              if (w.leanStatusChange) {
                await tx.orderStatusHistory.updateMany({
                  where: { orderId: w.orderId, exitedAt: null },
                  data: { exitedAt: now },
                })
                await tx.orderStatusHistory.create({
                  data: {
                    orderId: w.orderId,
                    fromStatus: w.previousStatus,
                    toStatus: w.appliedStatus,
                    actorUserId: args.agentUserId,
                    reason:
                      w.planned.reason ||
                      storedReason('callOutcome', { outcome }).reason,
                    reasonParams: { changeSource: 'queue', outcome },
                  },
                })
              }
              const created = await tx.confirmationAttempt.create({
                data: {
                  orderId: w.orderId,
                  tenantId: args.tenantId,
                  sessionId: session.id,
                  agentUserId: args.agentUserId,
                  outcome,
                  reason: w.planned.reason,
                  contactMade: w.planned.contactMade,
                  previousStatus: w.previousStatus,
                  previousCallbackAt: w.previousCallbackAt,
                  previousAttemptCount: w.previousAttemptCount,
                  previousUnreachableAt: w.previousUnreachableAt,
                  nextStatus: w.appliedStatus,
                  callbackAt: w.planned.callbackAt,
                  handleTimeMs: w.orderId === lock.orderId ? handleTimeMs : null,
                  undoExpiresAt: new Date(Date.now() + UNDO_WINDOW_MS),
                  ...(mutationId && w.orderId === lock.orderId
                    ? { clientMutationId: mutationId }
                    : {}),
                },
              })
              if (w.orderId === lock.orderId) {
                primaryAttemptId = created.id
                primaryConfirmed = isCountedAgentConfirmation({
                  outcome,
                  nextStatus: w.appliedStatus,
                })
              }
            }
            await tx.confirmationLock.deleteMany({
              where: { orderId: { in: pendingAttemptWrites.map((x) => x.orderId) } },
            })
            if (lock.phoneNormalized) {
              await tx.confirmationPhoneLock.deleteMany({
                where: {
                  tenantId: args.tenantId,
                  phoneNormalized: lock.phoneNormalized,
                  agentUserId: args.agentUserId,
                },
              })
            }
            await tx.confirmationSession.update({
              where: { id: session.id },
              data: {
                processedCount: { increment: 1 },
                ...(primaryConfirmed ? { confirmedCount: { increment: 1 } } : {}),
              },
            })
          },
          { timeout: 15_000 },
        )
      } catch (err) {
        if (
          mutationId &&
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          const replay = await this.prisma.confirmationAttempt.findFirst({
            where: { tenantId: args.tenantId, clientMutationId: mutationId },
          })
          if (replay) {
            return this.outcomeReplayResponse({
              tenantId: args.tenantId,
              agentUserId: args.agentUserId,
              session,
              attemptId: replay.id,
              skipNext: args.skipNext === true,
            })
          }
        }
        throw err
      }
    }

    const undoExpiresAt = new Date(Date.now() + UNDO_WINDOW_MS)
    this.queueEvents.notifyOrderAvailable(args.tenantId, {
      reason: 'lock_released',
    })

    const undo = primaryAttemptId
      ? {
          attemptId: primaryAttemptId,
          expiresAt: undoExpiresAt.toISOString(),
        }
      : null

    // Background side-effects must not count toward this request's DB RTT / duration.
    // Freeze BEFORE promote/prefetch so outcome stays ≤3 attributed queries.
    dbTrafficMeter.freezeRequest()
    for (const job of postCommitJobs) {
      void job().catch((err) =>
        this.logger.warn(
          `outcome post-commit: ${err instanceof Error ? err.message : String(err)}`,
        ),
      )
    }

    const prefs = await this.getPrefsCached(args.tenantId, args.agentUserId)

    // Promote PREFETCH → CURRENT after outcome (avoids stranded PREFETCH locks).
    // Runs after freeze — not on the response query budget.
    let currentOrderId: string | null = null
    let prefetchedOrderId: string | null = null
    try {
      const promoted = await this.claim.promoteAfterOutcome({
        tenantId: args.tenantId,
        agentUserId: args.agentUserId,
        session,
        prefs,
        settings,
      })
      currentOrderId = promoted.currentOrderId
      prefetchedOrderId = promoted.prefetchedOrderId
    } catch (err) {
      this.logger.warn(
        `promote after outcome: ${err instanceof Error ? err.message : String(err)}`,
      )
    }

    if (args.skipNext === true) {
      this.logger.log(`applyOutcome skipNext=${Date.now() - t0}ms next=${currentOrderId ?? 'none'}`)
      return {
        order: null,
        prefetch: null,
        empty: true as const,
        reason: 'empty' as const,
        nextOrderId: currentOrderId,
        prefetchedOrderId,
        stockShortages,
        undo,
        replayed: false as const,
        skippedSiblings,
      }
    }

    let next: Awaited<ReturnType<ConfirmationService['next']>>
    if (currentOrderId) {
      try {
        next = await this.nextWithPrefetch(
          args.tenantId,
          args.agentUserId,
          session.id,
          currentOrderId,
          settings,
          prefetchedOrderId,
          { lean: true },
        )
      } catch (err) {
        this.logger.warn(
          `cards after outcome: ${err instanceof Error ? err.message : String(err)}`,
        )
        next = {
          order: null,
          prefetch: null,
          empty: true as const,
          reason: 'empty' as const,
        }
      }
    } else {
      try {
        next = await this.next(args.tenantId, args.agentUserId, {
          settings,
          skipPresenceCheck: true,
        })
      } catch (err) {
        this.logger.warn(
          `next after outcome: ${err instanceof Error ? err.message : String(err)}`,
        )
        next = {
          order: null,
          prefetch: null,
          empty: true as const,
          reason: 'empty' as const,
        }
      }
    }
    this.logger.log(
      `applyOutcome ${args.skipNext ? 'skipNext' : 'embed'}=${Date.now() - t0}ms next=${currentOrderId ?? next.order?.id ?? 'none'}`,
    )
    return {
      ...next,
      nextOrderId: next.order?.id ?? currentOrderId,
      prefetchedOrderId: next.prefetch?.id ?? prefetchedOrderId,
      stockShortages,
      undo,
      skippedSiblings,
    }
    } catch (err) {
      // Keep the lock so the agent can retry. Surface coded reasons — never a bare generic 400.
      if (
        err instanceof ConflictException ||
        err instanceof NotFoundException ||
        err instanceof BadRequestException
      ) {
        throw err
      }
      const msg = err instanceof Error ? err.message : String(err)
      const prismaCode =
        typeof err === 'object' && err && 'code' in err
          ? String((err as { code: unknown }).code)
          : ''
      this.logger.error(
        `applyOutcome failed code=${prismaCode || 'n/a'}: ${msg}`,
        err instanceof Error ? err.stack : undefined,
      )
      if (
        prismaCode === 'P2002' ||
        /Unique constraint failed.*InventoryMovement|stock already reserved|already reserved/i.test(
          msg,
        )
      ) {
        throw new BadRequestException(apiMessage('confirmation.stockAlreadyReserved'))
      }
      if (/25P02|current transaction is aborted/i.test(msg)) {
        // Secondary symptom after a failed stock write — name the real cause.
        throw new BadRequestException(apiMessage('confirmation.stockAlreadyReserved'))
      }
      if (
        prismaCode === 'P2028' ||
        /Transaction not found|Transaction API error|timed out/i.test(msg)
      ) {
        throw new BadRequestException(apiMessage('confirmation.outcomeSaveFailed'))
      }
      if (/Transition invalide|invalid transition/i.test(msg)) {
        throw new BadRequestException(apiMessage('confirmation.statusAlreadyChanged'))
      }
      if (/stock.?short|insuffisan|not enough stock|AWAITING_STOCK/i.test(msg)) {
        throw new BadRequestException(apiMessage('confirmation.stockInsufficient'))
      }
      if (/locked|reprise par|taken by another|notLockedByYou/i.test(msg)) {
        throw new ConflictException(apiMessage('confirmation.orderLockedByOther'))
      }
      throw new BadRequestException(apiMessage('confirmation.outcomeSaveFailed'))
    }
  }

  private async spreadCallbackForAgent(
    tenantId: string,
    agentUserId: string,
    callbackAt: string | undefined,
    settings: TenantConfirmationSettingsDto,
  ): Promise<string | undefined> {
    if (!callbackAt) return callbackAt
    let at = new Date(callbackAt)
    if (!Number.isFinite(at.getTime())) return callbackAt
    // Spread ≥ 2 min vs other callbacks of the same agent (same-minute collision).
    for (let i = 0; i < 8; i++) {
      const windowStart = new Date(at.getTime() - 120_000)
      const windowEnd = new Date(at.getTime() + 120_000)
      const clash = await this.prisma.order.count({
        where: {
          tenantId,
          status: OrderStatus.POSTPONED,
          callbackAt: { gte: windowStart, lte: windowEnd },
          confirmationAttempts: {
            some: { agentUserId, undoneAt: null },
          },
        },
      })
      if (!clash) break
      at = addMinutesClampedToWorkday(at, 2, settings)
    }
    return at.toISOString()
  }

  /** Relâche le lock sans tentative — passe à la suivante (garde PREFETCH si possible). */
  /** « Rappel avant envoi » card: OK, envoyer / Décaler la date / Annuler, then the next card. */
  async applyRecallOutcome(
    tenantId: string,
    agentUserId: string,
    input: { outcome: RecallOutcome; date?: string; reason?: string; orderId?: string },
  ) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    if (session.pausedAt) throw new BadRequestException(apiMessage('confirmation.sessionPaused'))
    const current = await this.prisma.confirmationLock.findFirst({
      where: {
        tenantId,
        agentUserId,
        kind: ConfirmationLockKind.CURRENT,
        ...(input.orderId ? { orderId: input.orderId } : {}),
      },
      select: { orderId: true },
    })
    const orderId = input.orderId?.trim() || current?.orderId
    if (!orderId) {
      throw new ConflictException(apiMessage('confirmation.notLockedByYou'))
    }
    if (this.stores) {
      await this.stores.assertOrder(
        await this.stores.scopeFor({ tenantId, userId: agentUserId }),
        tenantId,
        orderId,
      )
    }
    await this.prisma.$transaction(async (tx) => {
      await assertLiveCurrentLock(tx, {
        tenantId,
        agentUserId,
        orderId,
        sessionId: session.id,
      })
      await (await this.scheduledDelivery()).recallOutcome(tenantId, orderId, input, { userId: agentUserId })
    })
    return this.skip(tenantId, agentUserId)
  }

  async skip(tenantId: string, agentUserId: string) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    if (session.pausedAt) throw new BadRequestException(apiMessage('confirmation.sessionPaused'))
    const current = await this.prisma.confirmationLock.findFirst({
      where: {
        agentUserId,
        kind: ConfirmationLockKind.CURRENT,
      },
    })
    if (current?.phoneNormalized) {
      await this.prisma.confirmationLock.deleteMany({
        where: {
          agentUserId,
          OR: [
            { kind: ConfirmationLockKind.CURRENT },
            {
              kind: ConfirmationLockKind.SIBLING,
              phoneNormalized: current.phoneNormalized,
            },
          ],
        },
      })
      await this.prisma.confirmationPhoneLock.deleteMany({
        where: {
          tenantId,
          agentUserId,
          phoneNormalized: current.phoneNormalized,
        },
      })
    } else {
      await this.prisma.confirmationLock.deleteMany({
        where: {
          agentUserId,
          kind: { in: [ConfirmationLockKind.CURRENT, ConfirmationLockKind.SIBLING] },
        },
      })
    }
    // Drop PREFETCH too — otherwise skip→next can leave a stale N+1 while reclaiming.
    await this.prisma.confirmationLock.deleteMany({
      where: { agentUserId, kind: ConfirmationLockKind.PREFETCH },
    })
    this.queueEvents.notifyOrderAvailable(tenantId, { reason: 'lock_released' })
    const skippedOrderId = current?.orderId
    // Claim the next card but never immediately re-lock the order we just skipped.
    return this.nextAfterSkip(tenantId, agentUserId, skippedOrderId)
  }

  async undo(tenantId: string, agentUserId: string, attemptId: string) {
    const attempt = await this.prisma.confirmationAttempt.findFirst({
      where: { id: attemptId, tenantId, agentUserId },
    })
    if (!attempt) throw new NotFoundException(apiMessage('confirmation.attemptNotFound'))
    if (attempt.undoneAt) throw new BadRequestException(apiMessage('confirmation.alreadyCancelled'))
    const deadline =
      attempt.undoExpiresAt?.getTime() ?? attempt.createdAt.getTime() + UNDO_WINDOW_MS
    if (Date.now() > deadline) {
      throw new BadRequestException(apiMessage('confirmation.undoWindowExpired'))
    }

    const session = await this.activeSession(tenantId, agentUserId)
    const order = await this.prisma.order.findUnique({ where: { id: attempt.orderId } })
    if (order && this.stores) {
      this.stores.assert(
        await this.stores.scopeFor({ tenantId, userId: agentUserId }),
        order.boutiqueId,
      )
    }
    // Report client (recall/hesitant) : remettre recallCount comme avant l’outcome.
    const recallBump =
      attempt.outcome === 'recall' || attempt.outcome === 'postpone' || attempt.outcome === 'hesitant'
        ? 1
        : 0
    const restoredRecallCount = Math.max(0, (order?.recallCount ?? 0) - recallBump)

    if (isNoContactOutcome(attempt.outcome as CallOutcome)) {
      await this.undoNoContactSamePhoneSiblings({
        tenantId,
        agentUserId,
        attempt,
      })
    }

    if (order && attempt.previousStatus && order.status !== attempt.previousStatus) {
      // Undoing « livrer plus tard »: drop the schedule; while held nothing was reserved, so nothing to release.
      const scheduleHeld = isScheduleHeld(order)
      await this.transitions.transition(order.id, attempt.previousStatus, {
        tenantId,
        actorUserId: agentUserId,
        reason: 'undo_confirmation',
        source: 'undo',
        ...(scheduleHeld ? { skipStockEffects: true } : {}),
        orderPatch: {
          callbackAt: attempt.previousCallbackAt,
          attemptCount: attempt.previousAttemptCount,
          unreachableAt: attempt.previousUnreachableAt,
          recallCount: restoredRecallCount,
          ...(isCountedAgentConfirmation({
            outcome: attempt.outcome,
            nextStatus: attempt.nextStatus,
          })
            ? { confirmedAt: null }
            : {}),
          ...(order.deliveryNotBefore
            ? { deliveryNotBefore: null, scheduleReleasedAt: null, recallBeforeShip: true }
            : {}),
        },
      })
    } else if (order) {
      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          callbackAt: attempt.previousCallbackAt,
          attemptCount: attempt.previousAttemptCount,
          unreachableAt: attempt.previousUnreachableAt,
          recallCount: restoredRecallCount,
        },
      })
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.confirmationAttempt.update({
        where: { id: attempt.id },
        data: { undoneAt: new Date() },
      })
      if (session) {
        await tx.confirmationSession.update({
          where: { id: session.id },
          data: {
            processedCount: { decrement: 1 },
            ...(isCountedAgentConfirmation({
              outcome: attempt.outcome,
              nextStatus: attempt.nextStatus,
            })
              ? { confirmedCount: { decrement: 1 } }
              : {}),
          },
        })
      }
      // Re-lock undone order for this agent (drop whatever /next took after outcome)
      if (session && !session.pausedAt) {
        await tx.confirmationLock.deleteMany({
          where: {
            OR: [{ orderId: attempt.orderId }, { agentUserId }],
          },
        })
        const relocked = await atomicUpsertOrderLock(tx, {
          orderId: attempt.orderId,
          tenantId,
          agentUserId,
          sessionId: session.id,
          kind: ConfirmationLockKind.CURRENT,
          phoneNormalized: null,
          ttlMs: LOCK_TTL_MS,
        })
        if (!relocked) {
          throw new ConflictException(takenByMessage(await readLockHolder(tx, attempt.orderId)))
        }
      }
    })

    if (
      isCountedAgentConfirmation({
        outcome: attempt.outcome,
        nextStatus: attempt.nextStatus,
      })
    ) {
      await this.prisma.upsellPointLedger.updateMany({
        where: { orderId: attempt.orderId, tenantId, status: UpsellPointStatus.PENDING },
        data: {
          status: UpsellPointStatus.CANCELLED,
          cancelledAt: new Date(),
          statusReason: 'undo_confirmation',
        },
      })
    }

    return this.orderCard(tenantId, attempt.orderId, agentUserId)
  }

  private cachesEnabled(): boolean {
    // E2E beforeEach mutates settings/sessions via Prisma (not updateSettings) —
    // in-process caches would leak stickiness/RULES/session across cases.
    return process.env.JEST_WORKER_ID == null || process.env.JEST_WORKER_ID === ''
  }

  private async getSettingsCached(tenantId: string): Promise<TenantConfirmationSettingsDto> {
    if (this.cachesEnabled()) {
      const hit = this.settingsCache.get(tenantId)
      if (hit && Date.now() - hit.at < ConfirmationService.CACHE_TTL_MS) return hit.value
    }
    const value = await this.getSettings(tenantId)
    if (this.cachesEnabled()) this.settingsCache.set(tenantId, { at: Date.now(), value })
    return value
  }

  private async getPrefsCached(
    tenantId: string,
    agentUserId: string,
  ): Promise<ConfirmationPrefs> {
    const key = `${tenantId}:${agentUserId}`
    if (this.cachesEnabled()) {
      const hit = this.prefsCache.get(key)
      if (hit && Date.now() - hit.at < ConfirmationService.CACHE_TTL_MS) return hit.value
    }
    const value = await this.getPrefs(tenantId, agentUserId)
    if (this.cachesEnabled()) this.prefsCache.set(key, { at: Date.now(), value })
    return value
  }

  async getSettings(tenantId: string): Promise<TenantConfirmationSettingsDto> {
    const row = await this.prisma.tenantConfirmationSettings.findUnique({
      where: { tenantId },
    })
    if (!row) {
      return {
        ...DEFAULT_CONFIRMATION_SETTINGS,
        statusSlaHours: effectiveStatusSlaHours({}),
        callOutcomeRules: defaultCallOutcomeRules(),
        callOutcomeDefaults: defaultCallOutcomeRules(),
        relancePlan: defaultRelancePlan(),
      }
    }
    const weightsRaw = row.priorityWeights
    const weights =
      weightsRaw && typeof weightsRaw === 'object' && !Array.isArray(weightsRaw)
        ? { ...DEFAULT_PRIORITY_WEIGHTS, ...(weightsRaw as PriorityWeights) }
        : { ...DEFAULT_PRIORITY_WEIGHTS }
    const storeRaw = row.storePriority
    const store =
      storeRaw && typeof storeRaw === 'object' && !Array.isArray(storeRaw)
        ? (storeRaw as Record<string, number>)
        : {}
    const mode = row.dispatchMode === 'RULES' ? 'RULES' : 'SHARED_POOL'
    const callHours = normalizeCallHoursFields({
      workDays: row.workDays,
      closedDates: row.closedDates,
      exceptionOpenings: row.exceptionOpenings,
    })
    return {
      workdayStart: row.workdayStart,
      workdayEnd: row.workdayEnd,
      timezone: row.timezone,
      ...callHours,
      dispatchMode: mode as DispatchMode,
      callbackStickiness: row.callbackStickiness === true,
      inactiveFallback: normalizeInactiveFallback(row.inactiveFallback),
      inactiveAfterMinutes: normalizeInactiveAfterMinutes(row.inactiveAfterMinutes),
      maxPerHour: row.maxPerHour,
      priorityWeights: weights,
      storePriority: store,
      slaHours: row.slaHours ?? 24,
      statusSlaHours: effectiveStatusSlaHours(parseStatusSlaHours(row.statusSlaHours)),
      prioritizeEnabled: row.prioritizeEnabled !== false,
      callbackLatenessCapHours:
        row.callbackLatenessCapHours != null
          ? Number(row.callbackLatenessCapHours)
          : 2,
      allowAgentFilters: row.allowAgentFilters === true,
      priorityOrder: normalizePriorityOrder(row.priorityOrder),
      ...this.readOutcomeStorage(row.callOutcomeRules),
      callOutcomeDefaults: defaultCallOutcomeRules(),
      queueOrder:
        row.queueOrder === 'recent' || row.queueOrder === 'oldest' ? row.queueOrder : 'priority',
      reassignAfterNoAnswer: row.reassignAfterNoAnswer === true,
      callRecordingEnabled: row.callRecordingEnabled === true,
      assignmentMode: row.assignmentMode === 'PUSH' ? 'PUSH' : 'SHARED_POOL',
      assignmentSplit:
        row.assignmentSplit === 'weighted' || row.assignmentSplit === 'confirm_rate'
          ? row.assignmentSplit
          : 'round_robin',
      assignmentWeights:
        row.assignmentWeights && typeof row.assignmentWeights === 'object' && !Array.isArray(row.assignmentWeights)
          ? (row.assignmentWeights as Record<string, number>)
          : {},
      assignmentRouting: Array.isArray(row.assignmentRouting)
        ? (row.assignmentRouting as TenantConfirmationSettingsDto['assignmentRouting'])
        : [],
      assignmentMaxOpen: row.assignmentMaxOpen ?? 20,
      assignmentShowPool: row.assignmentShowPool === true,
      assignmentOfflineMin: row.assignmentOfflineMin ?? 15,
      agentPriority: resolveAgentPrioritySettings(row.agentPriority),
    }
  }

  private readOutcomeStorage(raw: unknown): {
    callOutcomeRules: CallOutcomeRule[]
    relancePlan: RelancePlan
  } {
    const unpacked = unpackCallOutcomeStorage(raw)
    return {
      callOutcomeRules: unpacked.rules,
      relancePlan: unpacked.relancePlan,
    }
  }

  async updateSettings(tenantId: string, patch: Partial<TenantConfirmationSettingsDto>) {
    this.settingsCache.delete(tenantId)
    if (patch.callOutcomeRules !== undefined) {
      const problems = validateOutcomeRules(patch.callOutcomeRules)
      if (problems.length > 0) throw new BadRequestException(problems.join(' '))
      patch = { ...patch, callOutcomeRules: normalizeCallOutcomeRules(patch.callOutcomeRules) }
    }
    if (patch.relancePlan !== undefined) {
      patch = { ...patch, relancePlan: normalizeRelancePlan(patch.relancePlan) }
    }
    const current = await this.getSettings(tenantId)
    let priorityOrder = patch.priorityOrder
      ? normalizePriorityOrder(patch.priorityOrder)
      : current.priorityOrder
    // Sync legacy scalar fields from criterion params when order is patched
    const slaFromOrder = priorityOrder.find((i) => i.key === 'sla_waiting')?.params?.slaHours
    const lateFromOrder = priorityOrder.find((i) => i.key === 'callbacks')?.params?.lateCapHours
    const slaHours = Math.max(
      1,
      Math.round(Number(patch.slaHours ?? slaFromOrder ?? current.slaHours) || 24),
    )
    const callbackLatenessCapHours = Math.max(
      0,
      Number(patch.callbackLatenessCapHours ?? lateFromOrder ?? current.callbackLatenessCapHours) ||
        0,
    )
    priorityOrder = priorityOrder.map((item) => {
      if (item.key === 'sla_waiting') {
        return { ...item, params: { ...item.params, slaHours } }
      }
      if (item.key === 'callbacks') {
        return { ...item, params: { ...item.params, lateCapHours: callbackLatenessCapHours } }
      }
      return item
    })
    const callHours = normalizeCallHoursFields({
      workDays: patch.workDays ?? current.workDays,
      closedDates: patch.closedDates ?? current.closedDates,
      exceptionOpenings: patch.exceptionOpenings ?? current.exceptionOpenings,
    })
    const statusSlaHours = effectiveStatusSlaHours(
      parseStatusSlaHours(
        patch.statusSlaHours !== undefined ? patch.statusSlaHours : current.statusSlaHours,
      ),
    )
    const next = {
      ...current,
      ...patch,
      ...callHours,
      priorityWeights: patch.priorityWeights
        ? { ...current.priorityWeights, ...patch.priorityWeights }
        : current.priorityWeights,
      storePriority: patch.storePriority
        ? { ...current.storePriority, ...patch.storePriority }
        : current.storePriority,
      slaHours,
      statusSlaHours,
      callbackLatenessCapHours,
      prioritizeEnabled:
        patch.prioritizeEnabled != null
          ? Boolean(patch.prioritizeEnabled)
          : current.prioritizeEnabled,
      agentPriority:
        patch.agentPriority != null
          ? resolveAgentPrioritySettings({ ...current.agentPriority, ...patch.agentPriority })
          : resolveAgentPrioritySettings(current.agentPriority),
      allowAgentFilters:
        patch.allowAgentFilters != null
          ? Boolean(patch.allowAgentFilters)
          : current.allowAgentFilters,
      priorityOrder,
    }
    const relancePlan = normalizeRelancePlan(
      patch.relancePlan ?? current.relancePlan ?? defaultRelancePlan(),
    )
    const callOutcomeRules = applyRelancePlanToRules(
      normalizeCallOutcomeRules(patch.callOutcomeRules ?? current.callOutcomeRules ?? defaultCallOutcomeRules()),
      relancePlan,
    )
    Object.assign(next, { relancePlan, callOutcomeRules })
    const packedOutcomes = packCallOutcomeStorage(callOutcomeRules, relancePlan)
    await this.prisma.tenantConfirmationSettings.upsert({
      where: { tenantId },
      create: {
        tenantId,
        workdayStart: next.workdayStart,
        workdayEnd: next.workdayEnd,
        timezone: next.timezone,
        workDays: next.workDays as Prisma.InputJsonValue,
        closedDates: next.closedDates as Prisma.InputJsonValue,
        exceptionOpenings: next.exceptionOpenings as Prisma.InputJsonValue,
        dispatchMode: next.dispatchMode,
        callbackStickiness: next.callbackStickiness,
        inactiveFallback: normalizeInactiveFallback(next.inactiveFallback),
        inactiveAfterMinutes: normalizeInactiveAfterMinutes(next.inactiveAfterMinutes),
        maxPerHour: next.maxPerHour,
        priorityWeights: next.priorityWeights as Prisma.InputJsonValue,
        storePriority: next.storePriority as Prisma.InputJsonValue,
        slaHours: next.slaHours,
        statusSlaHours: next.statusSlaHours as Prisma.InputJsonValue,
        prioritizeEnabled: next.prioritizeEnabled,
        callbackLatenessCapHours: next.callbackLatenessCapHours,
        allowAgentFilters: next.allowAgentFilters,
        priorityOrder: next.priorityOrder as Prisma.InputJsonValue,
        callOutcomeRules: packedOutcomes as Prisma.InputJsonValue,
        queueOrder: next.queueOrder ?? 'priority',
        reassignAfterNoAnswer: next.reassignAfterNoAnswer === true,
        callRecordingEnabled: next.callRecordingEnabled === true,
        assignmentMode: next.assignmentMode ?? 'SHARED_POOL',
        assignmentSplit: next.assignmentSplit ?? 'round_robin',
        assignmentWeights: (next.assignmentWeights ?? {}) as Prisma.InputJsonValue,
        assignmentRouting: (next.assignmentRouting ?? []) as Prisma.InputJsonValue,
        assignmentMaxOpen: next.assignmentMaxOpen ?? 20,
        assignmentShowPool: next.assignmentShowPool === true,
        assignmentOfflineMin: next.assignmentOfflineMin ?? 15,
        agentPriority: (next.agentPriority ?? {}) as Prisma.InputJsonValue,
        updatedAt: new Date(),
      },
      update: {
        workdayStart: next.workdayStart,
        workdayEnd: next.workdayEnd,
        timezone: next.timezone,
        workDays: next.workDays as Prisma.InputJsonValue,
        closedDates: next.closedDates as Prisma.InputJsonValue,
        exceptionOpenings: next.exceptionOpenings as Prisma.InputJsonValue,
        dispatchMode: next.dispatchMode,
        callbackStickiness: next.callbackStickiness,
        inactiveFallback: normalizeInactiveFallback(next.inactiveFallback),
        inactiveAfterMinutes: normalizeInactiveAfterMinutes(next.inactiveAfterMinutes),
        maxPerHour: next.maxPerHour,
        priorityWeights: next.priorityWeights as Prisma.InputJsonValue,
        storePriority: next.storePriority as Prisma.InputJsonValue,
        slaHours: next.slaHours,
        statusSlaHours: next.statusSlaHours as Prisma.InputJsonValue,
        prioritizeEnabled: next.prioritizeEnabled,
        callbackLatenessCapHours: next.callbackLatenessCapHours,
        allowAgentFilters: next.allowAgentFilters,
        priorityOrder: next.priorityOrder as Prisma.InputJsonValue,
        callOutcomeRules: packedOutcomes as Prisma.InputJsonValue,
        queueOrder: next.queueOrder ?? 'priority',
        reassignAfterNoAnswer: next.reassignAfterNoAnswer === true,
        callRecordingEnabled: next.callRecordingEnabled === true,
        assignmentMode: next.assignmentMode ?? 'SHARED_POOL',
        assignmentSplit: next.assignmentSplit ?? 'round_robin',
        assignmentWeights: (next.assignmentWeights ?? {}) as Prisma.InputJsonValue,
        assignmentRouting: (next.assignmentRouting ?? []) as Prisma.InputJsonValue,
        assignmentMaxOpen: next.assignmentMaxOpen ?? 20,
        assignmentShowPool: next.assignmentShowPool === true,
        assignmentOfflineMin: next.assignmentOfflineMin ?? 15,
        agentPriority: (next.agentPriority ?? {}) as Prisma.InputJsonValue,
        updatedAt: new Date(),
      },
    })
    return this.getSettings(tenantId)
  }

  async listUnreachable(tenantId: string, boutiqueIds?: string[]) {
    const rows = await this.prisma.order.findMany({
      where: {
        tenantId,
        ...(boutiqueIds ? { boutiqueId: { in: boutiqueIds } } : {}),
        OR: [{ unreachableAt: { not: null } }, { status: OrderStatus.UNREACHABLE }],
      },
      orderBy: { unreachableAt: 'desc' },
      take: 100,
      select: {
        id: true,
        externalNumber: true,
        customerName: true,
        customerPhone: true,
        attemptCount: true,
        unreachableAt: true,
        status: true,
        total: true,
        currency: true,
      },
    })
    return {
      items: rows.map((r) => ({
        ...r,
        phone: formatTnPhoneDisplay(r.customerPhone),
        total: Number(r.total),
        unreachableAt: r.unreachableAt?.toISOString() ?? null,
      })),
    }
  }

  async listAttempts(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { id: true, callbackAt: true, attemptCount: true },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    const attempts = await this.prisma.confirmationAttempt.findMany({
      where: { orderId, tenantId, undoneAt: null },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    const agents = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(attempts.map((a) => a.agentUserId))] } },
      select: { id: true, fullName: true, email: true },
    })
    const byId = new Map(agents.map((a) => [a.id, a.fullName?.trim() || a.email]))
    return {
      attemptCount: order.attemptCount,
      callbackAt: order.callbackAt?.toISOString() ?? null,
      attempts: attempts.map((a) => ({
        id: a.id,
        outcome: a.outcome,
        reason: a.reason,
        callbackAt: a.callbackAt?.toISOString() ?? null,
        nextStatus: a.nextStatus,
        createdAt: a.createdAt.toISOString(),
        agentName: byId.get(a.agentUserId) ?? a.agentUserId,
      })),
    }
  }

  private planOutcome(args: {
    outcome: CallOutcome
    reason?: string
    recallPreset?: RecallPreset
    callbackAt?: string
    confirmStatus?: ConfirmStatusTarget
    orderStatus: OrderStatus
    attemptCount: number
    recallCount: number
    now: Date
    settings: TenantConfirmationSettingsDto
  }) {
    const { outcome, settings, now } = args
    let nextStatus: OrderStatus = args.orderStatus
    let callbackAt: Date | null = null
    let confirmed = false
    let reason = args.reason?.trim() || null
    let unreachableAt: Date | null = null
    let needsReviewAt: Date | null = null
    let confirmedAt: Date | null | undefined
    let relanceWho: RelanceWho = 'same_agent'
    let suggestWhatsapp = false
    let plannedNextAttempt: number | null = null
    const rules =
      settings.callOutcomeRules?.length
        ? settings.callOutcomeRules
        : defaultCallOutcomeRules()
    const plan = normalizeRelancePlan(settings.relancePlan ?? defaultRelancePlan())
    const rule = rules.find((row) => row.outcome === outcome)
    const contactMade = rule ? !rule.countsAsNoContact : !isNoContactOutcome(outcome)
    const noContactBump = rule ? (rule.countsAsNoContact ? 1 : 0) : isNoContactOutcome(outcome) ? 1 : 0
    // « Autre » en mode relance compte comme un report client (plafond Rappeler).
    const recallBump =
      isClientRecallOutcome(outcome) || (outcome === 'other' && rule?.retryable === true) ? 1 : 0

    const softCallback = (mins: number) => {
      // Toujours POSTPONED + callbackAt : hors file jusqu’à l’heure, visible supervisors.
      nextStatus = OrderStatus.POSTPONED
      callbackAt = toCallHours(new Date(now.getTime() + mins * 60_000), settings)
    }

    const outcomeLabelFr = rule?.label?.replace(/\s*\(.*\)$/, '') || outcome

    switch (outcome) {
      case 'confirmed': {
        const target = args.confirmStatus ?? 'CONFIRMED'
        if (target === 'AWAITING_STOCK') {
          nextStatus = OrderStatus.AWAITING_STOCK
          confirmedAt = now
          callbackAt = null
        } else if (target === 'POSTPONED') {
          nextStatus = OrderStatus.POSTPONED
          callbackAt = resolveRecallAt(args.recallPreset, args.callbackAt, now, settings)
          if (!args.recallPreset && !args.callbackAt) {
            callbackAt = defaultPostponeCallbackAt(settings, now)
          }
        } else {
          nextStatus = OrderStatus.CONFIRMED
          callbackAt = null
        }
        confirmed = isCountedAgentConfirmation({
          outcome: 'confirmed',
          nextStatus,
          confirmStatus: target,
        })
        if (confirmed) confirmedAt = now
        break
      }
      case 'recall':
      case 'postpone':
        nextStatus = OrderStatus.POSTPONED
        callbackAt = resolveRecallAt(args.recallPreset, args.callbackAt, now, settings)
        break
      case 'hesitant':
        softCallback(rule?.delayMinutes ?? 120)
        break
      case 'no_answer':
      case 'rejected':
      case 'busy':
      case 'phone_off': {
        const plannedNc = planNoContactFromRelance({
          plan,
          attemptCount: args.attemptCount,
          now,
          settings,
          outcomeMinMinutes: rule?.delayMinutes ?? 0,
          outcomeLabelFr,
        })
        nextStatus = plannedNc.nextStatus as OrderStatus
        callbackAt = plannedNc.callbackAt
        reason = plannedNc.reason
        unreachableAt = plannedNc.unreachableAt
        needsReviewAt = plannedNc.needsReviewAt
        relanceWho = plannedNc.who
        suggestWhatsapp = plannedNc.action === 'whatsapp_suggest'
        plannedNextAttempt = plannedNc.nextAttemptCount
        break
      }
      case 'do_not_call':
        nextStatus = rule?.targetStatus ?? OrderStatus.CANCELLED
        break
      case 'cancelled':
        if (!reason) throw new BadRequestException(apiMessage('confirmation.cancelReasonRequired'))
        nextStatus = OrderStatus.CANCELLED
        break
      case 'price_refuse':
        nextStatus = OrderStatus.CANCELLED
        reason = 'prix'
        break
      case 'delivery_refuse':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'delivery_refuse'
        break
      case 'fake_number':
      case 'wrong_number': // alias historique → Mauvais numéro
        nextStatus = OrderStatus.CANCELLED
        reason = 'fake_number'
        break
      case 'duplicate':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'duplicate'
        break
      case 'product_unavailable':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'product_unavailable'
        break
      case 'out_of_zone':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'out_of_zone'
        break
      case 'test_order':
        nextStatus = OrderStatus.CANCELLED
        reason = reason || 'test_order'
        break
      case 'disqualified': {
        if (!reason) throw new BadRequestException(apiMessage('confirmation.cancelReasonRequired'))
        nextStatus = rule?.targetStatus ?? OrderStatus.CANCELLED
        break
      }
      case 'other': {
        // Note libre obligatoire (min 5). Comportement = règle tenant :
        // retry (défaut) / annulation finale / rester en attente.
        const note = reason?.trim() ?? ''
        if (note.length < 5) {
          throw new BadRequestException(apiMessage('confirmation.otherNoteRequired'))
        }
        reason = note
        if (rule?.retryable) {
          softCallback(rule.delayMinutes ?? 60)
        } else if (rule?.targetStatus === 'PENDING' || (!rule?.targetStatus && !rule?.targetStageId)) {
          nextStatus = OrderStatus.PENDING
          callbackAt = null
        } else {
          nextStatus = rule?.targetStatus ?? OrderStatus.CANCELLED
          callbackAt = null
        }
        break
      }
      default:
        throw new BadRequestException(apiMessage('confirmation.unknownOutcome'))
    }

    let nextAttemptCount =
      plannedNextAttempt != null ? plannedNextAttempt : args.attemptCount + noContactBump
    let nextRecallCount = args.recallCount + recallBump

    // Plafond reports client → Annulée / Injoignable (plan.reportsMax), never loop on À rappeler.
    let recallCapped = false
    if (recallBump > 0) {
      const cap = planClientReportCap({
        plan,
        recallCount: args.recallCount,
        recallBump,
      })
      nextRecallCount = cap.nextRecallCount
      recallCapped = cap.capped
      if (cap.capped) {
        nextStatus = cap.nextStatus as OrderStatus
        reason = cap.reason
        callbackAt = cap.callbackAt
        unreachableAt =
          cap.nextStatus === 'UNREACHABLE' ? now : null
        needsReviewAt = null
      }
    }

    const noContactCapped =
      noContactBump > 0 &&
      (nextStatus === OrderStatus.UNREACHABLE ||
        (nextStatus === OrderStatus.CANCELLED && reason === 'injoignable') ||
        reason === 'injoignable_max_attempts' ||
        reason === 'low_priority_after_max')

    if (nextStatus !== args.orderStatus && !canTransition(args.orderStatus, nextStatus)) {
      this.logger.error(
        `Transition invalide ${args.orderStatus} → ${nextStatus} (outcome file)`,
      )
      throw new BadRequestException(apiMessage('confirmation.statusAlreadyChanged'))
    }

    const capped = Boolean(noContactCapped || recallCapped)
    return {
      nextStatus,
      callbackAt,
      nextAttemptCount,
      nextRecallCount,
      confirmed,
      reason,
      unreachableAt,
      needsReviewAt,
      confirmedAt,
      contactMade,
      stageId: capped ? rule?.failureStageId ?? null : rule?.targetStageId ?? null,
      relanceWho,
      suggestWhatsapp,
    }
  }

  /** Marque « Proposer une offre » (Analytics Confirmations — offres proposées). */
  async markUpsellOfferProposed(tenantId: string, agentUserId: string, orderId: string) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    return this.prisma.$transaction(async (tx) => {
      await assertLiveCurrentLock(tx, { tenantId, agentUserId, orderId, sessionId: session.id, allowSibling: true })
      const order = await tx.order.findFirst({
        where: { id: orderId, tenantId },
        select: { id: true, upsellOfferProposedAt: true },
      })
      if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
      if (order.upsellOfferProposedAt) {
        return { ok: true as const, proposedAt: order.upsellOfferProposedAt.toISOString() }
      }
      const updated = await tx.order.update({
        where: { id: orderId },
        data: { upsellOfferProposedAt: new Date() },
        select: { upsellOfferProposedAt: true },
      })
      return { ok: true as const, proposedAt: updated.upsellOfferProposedAt!.toISOString() }
    })
  }

  async patchOrder(
    tenantId: string,
    agentUserId: string,
    orderId: string,
    body: {
      customerName?: string
      customerPhone?: string
      customerPhone2?: string | null
      shippingAddress?: string
      shippingGov?: string
      shippingCity?: string
      shippingLocality?: string | null
      shippingLandmark?: string | null
      shippingZip?: string | null
      fulfillmentDivision2?: string | null
      shippingFee?: number
      shippingFeeWaiveReason?: string
      lines?: NormalizedOrderLine[]
      shippingNotes?: string
      deliveryNote?: string | null
      internalNote?: string | null
      packageOpen?: boolean | null
      /** Agent: switch a line to another offer of its product (quantity is never typed). */
      offerChange?: { lineIndex: number; units: number; reason?: string }
      /** Agent: add a product with one of its offers. */
      addOffer?: { variantId: string; units: number }
      /** Agent: swap a line for another product (upsell). */
      replaceLine?: { lineIndex: number; variantId: string }
      /** Agent: remove a line. */
      removeLine?: { lineIndex: number }
    },
    actorRole?: MembershipRole | string | null,
  ) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    // 409: the client must not queue/retry a lock miss (heal via /next would reclaim and allow a silent rewrite).
    await this.prisma.$transaction((tx) =>
      assertLiveCurrentLock(tx, {
        tenantId,
        agentUserId,
        orderId,
        sessionId: session.id,
        allowSibling: true,
      }),
    )

    const existing = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: {
        status: true,
        source: true,
        shippingGov: true,
        shippingCity: true,
        deliveryNote: true,
        internalNote: true,
        packageOpen: true,
        trackingNumber: true,
        carrier: true,
        deliveryNotBefore: true,
        externalNumber: true,
        labelPrintedAt: true,
      },
    })
    if (!existing) throw new NotFoundException(apiMessage('inventory.orderNotFound'))

    assertDelegationInGovernorate(
      {
        shippingGov: body.shippingGov != null ? body.shippingGov : existing.shippingGov,
        shippingCity: body.shippingCity != null ? body.shippingCity : existing.shippingCity,
      },
      existing,
    )
    if (zoneRequiredFor(existing.status)) {
      assertZoneComplete(
        {
          shippingGov: body.shippingGov != null ? body.shippingGov : existing.shippingGov,
          shippingCity: body.shippingCity != null ? body.shippingCity : existing.shippingCity,
        },
        'orders.zoneRequired',
      )
    }
    const data: Prisma.OrderUpdateInput = {}
    const historyReasons: string[] = []
    if (body.customerName != null) {
      data.customerName = cleanCustomerName(body.customerName) || body.customerName.trim()
    }
    if (body.customerPhone != null) {
      data.customerPhone = normalizeTnPhone(body.customerPhone)
      data.phoneNormalized = phoneNormalizedOf(data.customerPhone)
    }
    if (body.customerPhone2 !== undefined) {
      data.customerPhone2 = body.customerPhone2?.trim() ? normalizeTnPhone(body.customerPhone2) : null
    }
    if (body.shippingAddress != null) data.shippingAddress = body.shippingAddress.trim()
    if (body.shippingGov != null) data.shippingGov = body.shippingGov.trim() || null
    Object.assign(data, addressDetailsPatch(body))
    if (body.shippingCity != null) {
      data.shippingCity = body.shippingCity.trim()
      // A new délégation replaces a carrier délégation picked for the old address.
      if (body.fulfillmentDivision2 === undefined && data.shippingCity !== existing.shippingCity) {
        data.fulfillmentDivision2 = null
      }
    }
    if (body.fulfillmentDivision2 !== undefined) {
      data.fulfillmentDivision2 = body.fulfillmentDivision2?.trim() || null
      if (data.fulfillmentDivision2) data.fulfillmentError = null
    }
    if (body.shippingNotes != null) data.shippingNotes = body.shippingNotes.trim() || null
    if (body.deliveryNote !== undefined) {
      const next = body.deliveryNote?.trim() || null
      if (next && next.length > INTIGO_COURIER_NOTE_MAX) {
        throw new BadRequestException(apiMessage('common.invalid', { field: 'deliveryNote' }))
      }
      if ((existing.deliveryNote?.trim() || null) !== next) {
        data.deliveryNote = next
        if (existing.labelPrintedAt) data.labelVersion = { increment: 1 }
        historyReasons.push(
          next
            ? `Remarque livreur : ${next.slice(0, 120)}`
            : 'Remarque livreur effacée',
        )
      }
    }
    if (body.internalNote !== undefined) {
      const next = body.internalNote?.trim() || null
      if ((existing.internalNote?.trim() || null) !== next) {
        data.internalNote = next
        historyReasons.push(
          next ? `Note interne : ${next.slice(0, 120)}` : 'Note interne effacée',
        )
      }
    }
    if (body.packageOpen !== undefined && existing.packageOpen !== body.packageOpen) {
      data.packageOpen = body.packageOpen
      historyReasons.push(`Ouverture du colis : ${body.packageOpen ? 'oui' : 'non'}`)
    }
    let feeHistory: ReturnType<typeof shippingFeeHistoryFields> | null = null
    const waiveReason = parseShippingFeeWaiveReason(body.shippingFeeWaiveReason)
    if (body.shippingFee != null) {
      const nextFee = parseCustomerShippingFee(body.shippingFee)
      data.shippingFee = new Prisma.Decimal(nextFee)
      data.customerShippingWaived = nextFee <= 0.0005
      const cur = await this.prisma.order.findUnique({
        where: { id: orderId },
        select: { shippingFee: true, total: true, currency: true, tags: true },
      })
      if (cur && Math.abs(Number(cur.shippingFee) - nextFee) > 0.0005) {
        feeHistory = shippingFeeHistoryFields(
          Number(cur.shippingFee),
          nextFee,
          cur.currency,
          isShippingFeeLowered(Number(cur.shippingFee), nextFee) ? waiveReason : null,
        )
        if (!cur.tags.includes(SHIPPING_EDITED_TAG)) data.tags = { push: SHIPPING_EDITED_TAG }
        // Fee-only edit: the amount to collect follows the delivery line (the lines branch below recomputes it itself).
        if (!body.lines) {
          data.total = new Prisma.Decimal(Math.round((Number(cur.total) - Number(cur.shippingFee) + nextFee) * 1000) / 1000)
        }
      } else if (waiveReason) {
        await attachShippingFeeWaiveReason(this.prisma, orderId, agentUserId, waiveReason, cur?.currency)
      }
    } else if (waiveReason) {
      const cur = await this.prisma.order.findUnique({
        where: { id: orderId },
        select: { currency: true },
      })
      await attachShippingFeeWaiveReason(this.prisma, orderId, agentUserId, waiveReason, cur?.currency)
    }
    // Quantities are packs (1 / 2 / 3 units at their prices): nobody types a quantity or a price, whatever the role.
    let nextLines: NormalizedOrderLine[] | undefined = body.lines
    let offerPcts: number[] | undefined
    if (body.lines || body.offerChange || body.addOffer || body.replaceLine || body.removeLine) {
      const current = await this.prisma.order.findUnique({
        where: { id: orderId },
        select: { shippingFee: true, total: true, originalLines: true, lines: true, currency: true },
      })
      const oldLines = Array.isArray(current?.lines) ? (current!.lines as unknown as StoredOrderLine[]) : []
      const oldFee = Number(current?.shippingFee ?? 0)
      const oldTotal = Number(current?.total ?? 0)
      const feeNow = body.shippingFee != null ? body.shippingFee : oldFee
      const currency = current?.currency || 'TND'
      const oldPcts = effectiveLineDiscountPcts(oldLines, { total: oldTotal, shippingFee: oldFee })
      const originals = await this.originalsFor(tenantId, current?.originalLines, oldLines)
      if (body.offerChange || body.addOffer || body.replaceLine || body.removeLine) {
        const built = await this.applyOfferOps(
          tenantId,
          body,
          oldLines,
          oldPcts,
          currency,
          originals,
          existing.source,
        )
        nextLines = built.lines
        offerPcts = built.pcts
        historyReasons.push(built.note)
      } else if (body.lines) {
        const built = await this.packOnlyLines(tenantId, oldLines, oldPcts, body.lines, currency)
        // A full edit never loses the « Upsell » / « Cross-sell » tags of the lines it keeps.
        nextLines = carryLineSource(oldLines, built.lines, originals)
        offerPcts = built.pcts
        historyReasons.push(...built.notes)
      }
      const lines = nextLines!
      // Channel discount (EasySell…): follows the edited quantities at the same % per unit; the agent can remove it.
      const disc = offerPcts
        ? (() => {
            const subtotal = Math.round(lines.reduce((sum, l) => sum + Math.round(Number(l.quantity) * Number(l.unitPrice) * 1000) / 1000, 0) * 1000) / 1000
            const newDiscount = totalLineDiscount(lines, offerPcts)
            return {
              pcts: offerPcts,
              oldDiscount: totalLineDiscount(oldLines, oldPcts),
              newDiscount,
              subtotal,
              total: Math.round((subtotal - newDiscount + Number(feeNow)) * 1000) / 1000,
            }
          })()
        : reapplyChannelDiscount({
            oldLines,
            newLines: lines,
            oldTotal,
            oldShippingFee: oldFee,
            newShippingFee: feeNow,
          })
      const discountLabel = orderDiscountLabel(oldLines)
      data.lines = lines.map((l, i) => ({
        ...l,
        channelDiscountPct: disc.pcts[i] ?? 0,
        ...(discountLabel && (disc.pcts[i] ?? 0) > 0 ? { channelDiscountLabel: discountLabel } : {}),
      })) as unknown as Prisma.InputJsonValue
      data.total = new Prisma.Decimal(disc.total)
      if (!offerPcts && Math.abs(disc.newDiscount - disc.oldDiscount) > 0.0005) {
        const fmt = moneyAmountText
        historyReasons.push(
          disc.newDiscount <= 0.0005
            ? `Remise boutique retirée (−${fmt(disc.oldDiscount)} ${currency})`
            : `Remise boutique recalculée : −${fmt(disc.oldDiscount)} → −${fmt(disc.newDiscount)} ${currency} (même % par unité)`,
        )
      }
      const original = Array.isArray(current?.originalLines)
        ? (current!.originalLines as Array<Record<string, unknown>>)
        : Array.isArray(current?.lines)
          ? (current!.lines as Array<Record<string, unknown>>)
          : []
      const delta = computeSellDelta(
        original as never,
        lines as never,
      )
      data.upsellAmount = new Prisma.Decimal(delta.upsellAmount)
      data.crossSellAmount = new Prisma.Decimal(delta.crossSellAmount)
      data.upgradeAmount = new Prisma.Decimal(delta.upgradeAmount)
      data.downSellAmount = new Prisma.Decimal(delta.downSellAmount)
      data.sellChangeAgentId = agentUserId
    }

    if (Object.keys(data).length > 0) {
      await this.prisma.$transaction(async (tx) => {
        await assertLiveCurrentLock(tx, {
          tenantId,
          agentUserId,
          orderId,
          sessionId: session.id,
          allowSibling: true,
        })
        await tx.order.update({ where: { id: orderId }, data })
        for (const reason of historyReasons) {
          const at = new Date()
          await tx.orderStatusHistory.create({
            data: {
              orderId,
              fromStatus: existing.status,
              toStatus: existing.status,
              actorUserId: agentUserId,
              ...reasonWithCode(reason),
              reasonParams: {
                ...((reasonWithCode(reason).reasonParams as Record<string, unknown> | undefined) ?? {}),
                changeSource: 'queue',
              },
              enteredAt: at,
              exitedAt: at,
            },
          })
        }
        if (feeHistory) {
          const at = new Date()
          await tx.orderStatusHistory.create({
            data: {
              orderId,
              fromStatus: existing.status,
              toStatus: existing.status,
              actorUserId: agentUserId,
              reason: feeHistory.reason,
              reasonCode: feeHistory.reasonCode,
              reasonParams: {
                ...((feeHistory.reasonParams as Record<string, unknown> | undefined) ?? {}),
                changeSource: 'queue',
              },
              enteredAt: at,
              exitedAt: at,
            },
          })
        }
      })
    }
    if (nextLines) {
      await this.transitions.reReserveAfterLineChange({
        tenantId,
        orderId,
        actorUserId: agentUserId,
      }).catch((err) => {
        this.logger.warn(
          `reReserveAfterLineChange ${orderId}: ${err instanceof Error ? err.message : String(err)}`,
        )
      })
    }
    let courierNoteSync: CourierNoteSync = null
    if (data.deliveryNote !== undefined) {
      courierNoteSync = await syncCourierNoteToCarrier({
        moduleRef: this.moduleRef,
        tenantId,
        orderId,
        actorUserId: agentUserId,
        trackingNumber: existing.trackingNumber,
        carrierKey: existing.carrier,
        deliveryNote: body.deliveryNote?.trim() || null,
        deliveryNotBefore: existing.deliveryNotBefore,
        externalNumber: existing.externalNumber,
      })
    }
    const card = await this.orderCard(tenantId, orderId, agentUserId)
    return courierNoteSync ? { ...card, courierNoteSync } : card
  }

  /** « 2 unités (39,920 TND) » for history lines. */
  private offerLabel(units: number, price: number, currency: string) {
    return `${units} ${units > 1 ? 'unités' : 'unité'} (${moneyText(price, currency)})`
  }

  /** « Pack changé : 1 → 2 unités (49,950 → 89,900 TND) · Produit » (coded: shown in FR / EN / AR). */
  private packChangedNote(
    from: number,
    before: number,
    to: number,
    after: number,
    currency: string,
    product: string,
    opts?: { shopifyLowerReason?: string },
  ) {
    const note = opts?.shopifyLowerReason?.trim()
    if (note) {
      return storedReason(to === 1 ? 'packLoweredShopifyOne' : 'packLoweredShopify', {
        from,
        to,
        before: moneyAmountText(before),
        after: moneyAmountText(after),
        currency,
        product,
        note,
      }).reason
    }
    return storedReason(to === 1 ? 'packChangedOne' : 'packChanged', {
      from,
      to,
      before: moneyAmountText(before),
      after: moneyAmountText(after),
      currency,
      product,
    }).reason
  }

  /**
   * Full lines edit of the confirmation flow: every line is either kept exactly as it is (an imported quantity / price
   * stays until a pack is picked) or one of its product's packs at the line's unit price. Anything else — a free
   * quantity, a typed price, a lowered or raised discount — is a 400. The server sets the pack's exact %.
   */
  private async packOnlyLines(
    tenantId: string,
    oldLines: StoredOrderLine[],
    oldPcts: number[],
    newLines: Array<NormalizedOrderLine & { variantId?: string | null }>,
    currency: string,
  ): Promise<{ lines: NormalizedOrderLine[]; pcts: number[]; notes: string[] }> {
    const variantIds = newLines.map((l) => l.variantId).filter((id): id is string => Boolean(id))
    const specs: Awaited<ReturnType<OffersService['specsFor']>> =
      this.offers && variantIds.length ? await this.offers.specsFor(tenantId, variantIds) : new Map()
    const used = new Set<number>()
    const lines: NormalizedOrderLine[] = []
    const pcts: number[] = []
    const notes: string[] = []
    for (const l of newLines) {
      const idx = this.matchOldLine(oldLines, used, l)
      const old = idx >= 0 ? oldLines[idx] : undefined
      if (old) used.add(idx)
      const quantity = Number(l.quantity)
      const unitPrice = Number(l.unitPrice)
      const sentPct = typeof l.channelDiscountPct === 'number' ? l.channelDiscountPct : undefined
      const oldPct = old ? oldPcts[idx] ?? 0 : 0
      if (
        old &&
        quantity === Number(old.quantity) &&
        Math.abs(unitPrice - Number(old.unitPrice)) <= 0.0005 &&
        (sentPct === undefined || Math.abs(sentPct - oldPct) < 0.0001)
      ) {
        lines.push(l)
        pcts.push(oldPct)
        continue
      }
      const view = l.variantId ? specs.get(l.variantId) : undefined
      const base = old ? Number(old.unitPrice) : view?.unitPrice
      const pack =
        view && base != null && Math.abs(unitPrice - base) <= 0.0005
          ? view.offers.map((sp) => computeOffer(base, sp)).find((o) => o.units === quantity)
          : undefined
      const product = old?.catalogTitle || old?.title || l.title || ''
      if (
        !pack ||
        (sentPct !== undefined && Math.abs(lineNetPrice({ quantity, unitPrice, discountPct: sentPct }) - pack.price) >= 0.0015)
      ) {
        throw new BadRequestException(apiMessage('confirmation.packOnly', { product, quantity }))
      }
      lines.push({ ...l, quantity: pack.units, unitPrice: base! } as NormalizedOrderLine)
      pcts.push(pack.discountPct)
      notes.push(
        old
          ? this.packChangedNote(
              Number(old.quantity),
              lineNetPrice({ quantity: old.quantity, unitPrice: old.unitPrice, discountPct: oldPct }),
              pack.units,
              pack.price,
              currency,
              product,
            )
          : `Produit ajouté : ${product} · ${this.offerLabel(pack.units, pack.price, currency)}`,
      )
    }
    oldLines.forEach((o, i) => {
      if (!used.has(i)) notes.push(`Produit retiré : ${o.catalogTitle || o.title} (${Number(o.quantity)} unité(s))`)
    })
    return { lines, pcts, notes }
  }

  /** Index of the stored line a submitted line stands for (same variant, else same custom title), or -1. */
  private matchOldLine(
    oldLines: StoredOrderLine[],
    used: Set<number>,
    l: NormalizedOrderLine & { variantId?: string | null },
  ): number {
    const idx = l.variantId ? oldLines.findIndex((o, i) => !used.has(i) && o.variantId === l.variantId) : -1
    if (idx >= 0) return idx
    return oldLines.findIndex(
      (o, i) =>
        !used.has(i) &&
        !o.variantId &&
        !l.variantId &&
        o.title === l.title &&
        (o.variantTitle ?? null) === (l.variantTitle ?? null),
    )
  }

  /** Lines the order arrived with, each product known (ingest stores the variant; the product is read when missing). */
  private async originalsFor(tenantId: string, originalLines: unknown, currentLines: StoredOrderLine[]) {
    const originals = originalsOf(originalLines, currentLines)
    const missing = [...new Set(originals.filter((o) => !o.productId && o.variantId).map((o) => o.variantId as string))]
    if (!missing.length) return originals
    const rows = await this.prisma.variant.findMany({
      where: { id: { in: missing }, tenantId },
      select: { id: true, productId: true },
    })
    const productOf = new Map(rows.map((r) => [r.id, r.productId]))
    return originals.map((o) =>
      !o.productId && o.variantId && productOf.has(o.variantId) ? { ...o, productId: productOf.get(o.variantId) } : o,
    )
  }

  /**
   * Offer switch / add-with-offer / replace-with-another-product. Rebuilds the stored lines: the line takes the offer's
   * units and its exact % (so gross × % = the offer price to the millime). A line imported at a quantity / price that
   * matches no pack can switch to a real pack, never back to a free value.
   */
  private async applyOfferOps(
    tenantId: string,
    body: {
      offerChange?: { lineIndex: number; units: number; reason?: string }
      addOffer?: { variantId: string; units: number }
      replaceLine?: { lineIndex: number; variantId: string }
      removeLine?: { lineIndex: number }
    },
    oldLines: StoredOrderLine[],
    oldPcts: number[],
    currency: string,
    originals: StoredOrderLine[],
    orderSource?: string | null,
  ): Promise<{ lines: NormalizedOrderLine[]; pcts: number[]; note: string }> {
    if (!this.offers) throw new BadRequestException(apiMessage('offers.notAvailable'))
    const lines = oldLines.map((l) => ({ ...l })) as unknown as NormalizedOrderLine[]
    const pcts = [...oldPcts]

    const loadVariant = async (variantId: string) => {
      const variant = await this.prisma.variant.findFirst({
        where: { id: variantId, tenantId },
        select: {
          id: true,
          title: true,
          imageUrl: true,
          productId: true,
          price: true,
          product: { select: { title: true, imageUrl: true } },
        },
      })
      if (!variant) throw new NotFoundException(apiMessage('offers.variantNotFound'))
      return variant
    }
    /** Offer of a variant for N units; a variant without offers (bundle / legacy quantity offer) sells 1 at its price. */
    const priceOffer = async (variantId: string, units: number, price: number) => {
      const view = (await this.offers!.specsFor(tenantId, [variantId])).get(variantId)
      if (!view) {
        if (units !== 1) throw new BadRequestException(apiMessage('offers.unknownOffer'))
        return computeOffer(price, { units: 1, price: null, discountPct: null })
      }
      const spec = view.offers.find((o) => o.units === units)
      if (!spec) throw new BadRequestException(apiMessage('offers.unknownOffer'))
      return computeOffer(price, spec)
    }
    const newLineOf = (
      variant: Awaited<ReturnType<typeof loadVariant>>,
      computed: ReturnType<typeof computeOffer>,
      source: StoredOrderLine['source'],
    ) => {
      const variantTitle = variant.title?.trim()
      return {
        ...(source ? { source } : {}),
        title: variant.product?.title || variant.title || '',
        ...(variantTitle && !/^(default(\s*title)?|d[ée]faut)$/i.test(variantTitle) ? { variantTitle } : {}),
        quantity: computed.units,
        unitPrice: Number(variant.price),
        ...(variant.imageUrl || variant.product?.imageUrl
          ? { imageUrl: (variant.imageUrl || variant.product?.imageUrl) as string }
          : {}),
        variantId: variant.id,
        productId: variant.productId,
        mappingStatus: 'MAPPED',
      } as unknown as NormalizedOrderLine
    }

    if (body.removeLine) {
      const idx = Math.floor(Number(body.removeLine.lineIndex))
      const old = oldLines[idx]
      if (!old) throw new NotFoundException(apiMessage('confirmation.lineNotFound'))
      lines.splice(idx, 1)
      pcts.splice(idx, 1)
      return { lines, pcts, note: `Produit retiré : ${old.catalogTitle || old.title} (${Number(old.quantity)} unité(s))` }
    }

    if (body.replaceLine) {
      const idx = Math.floor(Number(body.replaceLine.lineIndex))
      const old = oldLines[idx]
      if (!old) throw new NotFoundException(apiMessage('confirmation.lineNotFound'))
      const variant = await loadVariant(String(body.replaceLine.variantId ?? ''))
      const view = (await this.offers.specsFor(tenantId, [variant.id])).get(variant.id)
      const units = view?.offers.some((o) => o.units === Number(old.quantity)) ? Number(old.quantity) : 1
      const computed = await priceOffer(variant.id, units, Number(variant.price))
      // Swapping a variant of the same product keeps the line's tag; another product is tagged like a new add.
      const source = lineSourceFor(variant.productId, originals, {
        units: computed.units,
        others: oldLines.filter((_, i) => i !== idx),
      })
      lines[idx] = newLineOf(variant, computed, source)
      pcts[idx] = computed.discountPct
      return {
        lines,
        pcts,
        note: `Produit remplacé : ${old.catalogTitle || old.title} → ${variant.product?.title || variant.title} · ${this.offerLabel(computed.units, computed.price, currency)}`,
      }
    }

    const units = Math.floor(Number(body.offerChange?.units ?? body.addOffer?.units))
    if (!Number.isInteger(units) || units < 1) throw new BadRequestException(apiMessage('offers.invalidUnits'))

    // An added offer is always a new line, even for a product already in the cart (3 units + 2 units = 5, two bags).
    let idx = -1
    let addVariantId: string | null = null
    if (body.offerChange) {
      idx = Math.floor(Number(body.offerChange.lineIndex))
      if (!oldLines[idx]) throw new NotFoundException(apiMessage('confirmation.lineNotFound'))
    } else if (body.addOffer) {
      addVariantId = String(body.addOffer.variantId ?? '')
    }

    if (idx >= 0) {
      const old = oldLines[idx]!
      if (!old.variantId) throw new ForbiddenException(apiMessage('confirmation.quantityLocked'))
      const view = (await this.offers.specsFor(tenantId, [old.variantId])).get(old.variantId)
      if (!view) throw new ForbiddenException(apiMessage('confirmation.quantityLocked'))
      const computed = view.offers.map((sp) => computeOffer(Number(old.unitPrice), sp))
      const target = computed.find((o) => o.units === units)
      if (!target) throw new BadRequestException(apiMessage('offers.unknownOffer'))
      const fromUnits = Number(old.quantity)
      const shopifyLower =
        String(orderSource ?? '').toLowerCase() === 'shopify' && target.units < fromUnits
      const lowerReason = String(body.offerChange?.reason ?? '').trim()
      if (shopifyLower && !lowerReason) {
        throw new BadRequestException(apiMessage('confirmation.shopifyPackLowerReasonRequired'))
      }
      // More units than the order arrived with = upsell; back to the original units = no tag.
      const { source: _oldSource, ...rest } = lines[idx]! as unknown as StoredOrderLine
      const source = lineSourceFor(old.productId, originals, {
        units: target.units,
        others: oldLines.filter((_, i) => i !== idx),
      })
      lines[idx] = { ...rest, ...(source ? { source } : {}), quantity: target.units } as unknown as NormalizedOrderLine
      pcts[idx] = target.discountPct
      const before = lineNetPrice({ quantity: old.quantity, unitPrice: old.unitPrice, discountPct: oldPcts[idx] })
      return {
        lines,
        pcts,
        note: this.packChangedNote(
          fromUnits,
          before,
          target.units,
          target.price,
          currency,
          old.catalogTitle || old.title,
          shopifyLower ? { shopifyLowerReason: lowerReason } : undefined,
        ),
      }
    }

    const variant = await loadVariant(addVariantId!)
    const computed = await priceOffer(variant.id, units, Number(variant.price))
    const already = oldLines.some((l) => l.variantId === variant.id)
    lines.push(
      newLineOf(variant, computed, lineSourceFor(variant.productId, originals, { units: computed.units, others: oldLines })),
    )
    pcts.push(computed.discountPct)
    const title = variant.product?.title || variant.title
    return {
      lines,
      pcts,
      note: already
        ? `Offre ajoutée : ${computed.units} ${computed.units > 1 ? 'unités' : 'unité'} (+${moneyAmountText(computed.price)}) · ${title}`
        : `Produit ajouté : ${title} · ${this.offerLabel(computed.units, computed.price, currency)}`,
    }
  }

  async setDailyGoal(tenantId: string, membershipId: string, goal: number) {
    const n = Math.max(1, Math.min(500, Math.floor(goal)))
    const m = await this.prisma.membership.findFirst({
      where: { id: membershipId, tenantId },
    })
    if (!m) throw new NotFoundException(apiMessage('confirmation.memberNotFound'))
    return this.prisma.membership.update({
      where: { id: membershipId },
      data: { dailyConfirmationGoal: n },
      select: {
        id: true,
        userId: true,
        role: true,
        dailyConfirmationGoal: true,
      },
    })
  }

  /** Same-number history already used by the confirmation card (previous orders of this phone). */
  private samePhoneWhere(phone: string | null | undefined) {
    return samePhoneLookupWhere(phone)
  }

  /** Same tenant + same phone, last 48 h, excluding this order. One indexed lookup. */
  private recentSamePhone(tenantId: string, orderId: string, phone: string | null | undefined) {
    return this.prisma.order.findMany({
      where: {
        tenantId,
        ...this.samePhoneWhere(phone),
        id: { not: orderId },
        createdAt: { gte: new Date(Date.now() - 48 * 60 * 60 * 1000) },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, externalNumber: true },
      take: 20,
    })
  }

  private phoneDupPayload(recent: Array<{ id: string; externalNumber: string | null }>) {
    return {
      probableDuplicate: recent.length > 0,
      phoneOrdersIn48h: {
        count: recent.length + 1,
        others: recent.map((r) => ({ id: r.id, externalNumber: r.externalNumber })),
      },
    }
  }

  private lineFingerprint(lines: unknown): string {
    const arr = Array.isArray(lines) ? (lines as StoredOrderLine[]) : []
    return arr
      .map((l) => {
        const key = (l.variantId || l.productId || l.title || '').trim().toLowerCase()
        return key ? `${key}×${Number(l.quantity) || 0}` : ''
      })
      .filter(Boolean)
      .sort()
      .join('|')
  }

  private sameProductsWithin48h(
    current: { createdAt: Date; lines: unknown },
    sibling: { createdAt: Date; lines: unknown },
  ): boolean {
    if (this.lineFingerprint(current.lines) !== this.lineFingerprint(sibling.lines)) return false
    return Math.abs(current.createdAt.getTime() - sibling.createdAt.getTime()) <= 48 * 60 * 60 * 1000
  }

  /** Same-phone siblings locked with the current call: number, source, lines, address, duplicate flag. */
  private async relatedOrdersPayload(
    tenantId: string,
    current: { id: string; createdAt: Date; lines: unknown },
    siblingIds: string[],
  ) {
    if (!siblingIds.length) return []
    const rows = await this.prisma.order.findMany({
      where: { id: { in: siblingIds }, tenantId },
      select: {
        id: true,
        externalNumber: true,
        status: true,
        total: true,
        currency: true,
        createdAt: true,
        source: true,
        isLead: true,
        leadImportBatch: { select: { label: true } },
        lines: true,
        shippingAddress: true,
        shippingGov: true,
        shippingCity: true,
        shippingLocality: true,
        shippingLandmark: true,
      },
    })
    const attempts = await this.prisma.confirmationAttempt.findMany({
      where: { tenantId, orderId: { in: siblingIds }, undoneAt: null },
      orderBy: { createdAt: 'desc' },
      take: 40,
      select: {
        id: true,
        orderId: true,
        outcome: true,
        reason: true,
        callbackAt: true,
        createdAt: true,
      },
    })
    const attemptsByOrder = new Map<string, typeof attempts>()
    for (const row of attempts) {
      const list = attemptsByOrder.get(row.orderId) ?? []
      if (list.length < 8) list.push(row)
      attemptsByOrder.set(row.orderId, list)
    }
    const byId = new Map(rows.map((r) => [r.id, r]))
    return siblingIds.flatMap((id) => {
      const r = byId.get(id)
      if (!r) return []
      const lines = Array.isArray(r.lines) ? (r.lines as StoredOrderLine[]) : []
      return [
        {
          id: r.id,
          externalNumber: r.externalNumber,
          status: r.status,
          total: Number(r.total),
          currency: r.currency,
          createdAt: r.createdAt.toISOString(),
          source: r.source,
          isLead: r.isLead === true,
          leadCampaign: r.leadImportBatch?.label ?? null,
          probableDuplicate: this.sameProductsWithin48h(current, r),
          shippingAddress: r.shippingAddress,
          shippingGov: r.shippingGov,
          shippingCity: r.shippingCity,
          shippingLocality: r.shippingLocality,
          shippingLandmark: r.shippingLandmark,
          lines: lines.map((l) => ({
            title: displayProductTitle(l.catalogTitle || l.title, l.variantTitle),
            variantTitle: l.variantTitle ?? null,
            quantity: l.quantity,
            unitPrice: Number(l.unitPrice),
          })),
          attempts: (attemptsByOrder.get(r.id) ?? []).map((a) => ({
            id: a.id,
            outcome: a.outcome,
            reason: a.reason,
            callbackAt: a.callbackAt?.toISOString() ?? null,
            createdAt: a.createdAt.toISOString(),
          })),
        },
      ]
    })
  }

  /** Undo the same no-contact click on other orders of this phone. */
  private async undoNoContactSamePhoneSiblings(args: {
    tenantId: string
    agentUserId: string
    attempt: {
      id: string
      orderId: string
      outcome: string
      createdAt: Date
    }
  }) {
    const primary = await this.prisma.order.findFirst({
      where: { id: args.attempt.orderId, tenantId: args.tenantId },
      select: { customerPhone: true, phoneNormalized: true },
    })
    if (!primary) return
    const windowStart = new Date(args.attempt.createdAt.getTime() - 5_000)
    const windowEnd = new Date(args.attempt.createdAt.getTime() + 5_000)
    const siblings = await this.prisma.confirmationAttempt.findMany({
      where: {
        tenantId: args.tenantId,
        agentUserId: args.agentUserId,
        outcome: args.attempt.outcome,
        undoneAt: null,
        id: { not: args.attempt.id },
        orderId: { not: args.attempt.orderId },
        createdAt: { gte: windowStart, lte: windowEnd },
        order: this.samePhoneWhere(primary.phoneNormalized ?? primary.customerPhone),
      },
    })
    for (const sibling of siblings) {
      const order = await this.prisma.order.findFirst({
        where: { id: sibling.orderId, tenantId: args.tenantId },
      })
      if (!order) continue
      if (sibling.previousStatus && order.status !== sibling.previousStatus) {
        await this.transitions.transition(order.id, sibling.previousStatus, {
          tenantId: args.tenantId,
          actorUserId: args.agentUserId,
          reason: 'undo_confirmation',
          source: 'undo',
          orderPatch: {
            callbackAt: sibling.previousCallbackAt,
            attemptCount: sibling.previousAttemptCount,
            unreachableAt: sibling.previousUnreachableAt,
          },
        })
      } else {
        await this.prisma.order.updateMany({
          where: { id: order.id, tenantId: args.tenantId },
          data: {
            callbackAt: sibling.previousCallbackAt,
            attemptCount: sibling.previousAttemptCount,
            unreachableAt: sibling.previousUnreachableAt,
          },
        })
      }
      await this.prisma.confirmationAttempt.update({
        where: { id: sibling.id },
        data: { undoneAt: new Date() },
      })
    }
  }

  /** Open PENDING/POSTPONED same-phone orders not locked by another agent. */
  private async openUnlockedSamePhoneOrderIds(args: {
    tenantId: string
    currentOrderId: string
    phone: string | null | undefined
    agentUserId: string
  }): Promise<string[]> {
    const phone = phoneNormalizedOf(args.phone)
    if (!phone && !args.phone) return []
    const rows = await this.prisma.order.findMany({
      where: {
        tenantId: args.tenantId,
        id: { not: args.currentOrderId },
        status: { in: [OrderStatus.PENDING, OrderStatus.POSTPONED] },
        ...this.samePhoneWhere(args.phone),
      },
      select: { id: true },
      take: 50,
    })
    if (!rows.length) return []
    const now = new Date()
    const lockedByOther = await this.prisma.confirmationLock.findMany({
      where: {
        tenantId: args.tenantId,
        orderId: { in: rows.map((r) => r.id) },
        expiresAt: { gt: now },
        agentUserId: { not: args.agentUserId },
      },
      select: { orderId: true },
    })
    const blocked = new Set(lockedByOther.map((l) => l.orderId))
    return rows.map((r) => r.id).filter((id) => !blocked.has(id))
  }

  /**
   * Apply-all: take SIBLING locks for same-phone open orders in one transaction.
   * Cancelled / gone siblings are skipped; a sibling we cannot lock is skipped, never a 409 for the whole outcome.
   */
  private async lockOutcomeSiblings(args: {
    tenantId: string
    agentUserId: string
    sessionId: string
    currentOrderId: string
    currentPhone: string | null | undefined
    requestedIds: string[]
    skippedSiblings: Array<{ id: string; reason: 'cancelled' | 'unlocked' | 'other_phone' }>
  }): Promise<string[]> {
    const siblingIds = args.requestedIds.filter((id) => id !== args.currentOrderId)
    if (!siblingIds.length) return [args.currentOrderId]
    const phone = phoneNormalizedOf(args.currentPhone)
    const locked = [args.currentOrderId]
    await this.prisma.$transaction(async (tx) => {
      for (const id of siblingIds) {
        const order = await tx.order.findFirst({
          where: { id, tenantId: args.tenantId },
          select: { id: true, status: true, customerPhone: true },
        })
        if (!order || (order.status !== OrderStatus.PENDING && order.status !== OrderStatus.POSTPONED)) {
          args.skippedSiblings.push({ id, reason: 'cancelled' })
          await tx.confirmationLock.deleteMany({ where: { orderId: id, tenantId: args.tenantId } })
          continue
        }
        if (!phone || phoneNormalizedOf(order.customerPhone) !== phone) {
          args.skippedSiblings.push({ id, reason: 'other_phone' })
          continue
        }
        const row = await atomicUpsertOrderLock(tx, {
          orderId: id,
          tenantId: args.tenantId,
          agentUserId: args.agentUserId,
          sessionId: args.sessionId,
          kind: ConfirmationLockKind.SIBLING,
          phoneNormalized: phone,
          ttlMs: LOCK_TTL_MS,
        })
        if (!row) {
          args.skippedSiblings.push({ id, reason: 'unlocked' })
          continue
        }
        locked.push(id)
      }
    })
    return locked
  }

  private async releaseCancelledBags(
    tenantId: string,
    orderId: string,
    tx: Prisma.TransactionClient,
  ) {
    const prepack = this.moduleRef?.get(WmsPrepackService, { strict: false })
    if (!prepack) return
    await prepack.releaseForOrder(tenantId, orderId, tx)
  }

  logRejectedOutcome(
    args: { tenantId: string; agentUserId: string; outcome: string; orderIds?: string[] },
    err: unknown,
  ) {
    this.logRejectedWrite(
      {
        tenantId: args.tenantId,
        agentUserId: args.agentUserId,
        route: 'outcome',
        outcome: args.outcome,
        orderId: args.orderIds?.[0] ?? '',
      },
      err,
    )
  }

  logRejectedWrite(
    args: {
      tenantId: string
      agentUserId: string
      route: string
      orderId?: string
      outcome?: string
    },
    err: unknown,
  ) {
    const orderId = args.orderId ?? ''
    let code = 'n/a'
    let message = err instanceof Error ? err.message : String(err)
    if (err instanceof HttpException) {
      const body = err.getResponse()
      if (typeof body === 'object' && body && 'messageCode' in body) {
        code = String((body as { messageCode?: unknown }).messageCode ?? err.getStatus())
      } else {
        code = String(err.getStatus())
      }
      if (typeof body === 'object' && body && 'message' in body) {
        message = String((body as { message?: unknown }).message ?? message)
      }
    }
    this.logger.warn(
      `write rejected route=${args.route} order=${orderId} outcome=${args.outcome ?? ''} agent=${args.agentUserId} tenant=${args.tenantId} code=${code} ${message}`,
    )
  }

  /**
   * Cancel one same-phone sibling as a duplicate. The current call stays locked;
   * no extra lock is taken.
   */
  async cancelSiblingDuplicate(tenantId: string, agentUserId: string, siblingOrderId: string) {
    const session = await this.requireActiveSession(tenantId, agentUserId)
    if (session.pausedAt) throw new BadRequestException(apiMessage('confirmation.sessionPaused'))
    const current = await this.prisma.confirmationLock.findFirst({
      where: {
        tenantId,
        agentUserId,
        kind: ConfirmationLockKind.CURRENT,
      },
      include: { order: true },
    })
    if (!current?.order) throw new ConflictException(apiMessage('confirmation.notLockedByYou'))
    await this.prisma.$transaction((tx) =>
      assertLiveCurrentLock(tx, {
        tenantId,
        agentUserId,
        orderId: current.orderId,
        sessionId: session.id,
      }),
    )
    const siblingLock = await this.prisma.confirmationLock.findFirst({
      where: {
        tenantId,
        agentUserId,
        orderId: siblingOrderId,
        kind: ConfirmationLockKind.SIBLING,
      },
    })
    const sibling = await this.prisma.order.findFirst({
      where: { id: siblingOrderId, tenantId },
    })
    if (!sibling) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    if (sibling.id === current.order.id) throw new ConflictException(apiMessage('confirmation.notLockedByYou'))
    const samePhone =
      phoneNormalizedOf(sibling.customerPhone) &&
      phoneNormalizedOf(sibling.customerPhone) === phoneNormalizedOf(current.order.customerPhone)
    if (!siblingLock && !samePhone) throw new ConflictException(apiMessage('confirmation.notLockedByYou'))
    if (sibling.status !== OrderStatus.PENDING && sibling.status !== OrderStatus.POSTPONED) {
      throw new BadRequestException(apiMessage('confirmation.alreadyStatusLeftQueue', { orderStatus: sibling.status }))
    }
    if (!this.sameProductsWithin48h(current.order, sibling)) {
      throw new BadRequestException(apiMessage('confirmation.notDuplicateSibling'))
    }
    await this.prisma.$interactiveTransaction(async (tx) => {
      await this.transitions.transition(sibling.id, OrderStatus.CANCELLED, {
        tenantId,
        actorUserId: agentUserId,
        reason: storedReason('callOutcome', { outcome: 'duplicate' }).reason,
        source: 'queue',
        cancelReason: OrderCancelReason.DUPLICATE,
        tx,
      })
      await this.releaseCancelledBags(tenantId, sibling.id, tx)
    })
    await this.prisma.confirmationAttempt.create({
      data: {
        orderId: sibling.id,
        tenantId,
        sessionId: session.id,
        agentUserId,
        outcome: 'duplicate',
        reason: 'duplicate',
        contactMade: true,
        previousStatus: sibling.status,
        previousCallbackAt: sibling.callbackAt,
        previousAttemptCount: sibling.attemptCount,
        previousUnreachableAt: sibling.unreachableAt,
        nextStatus: OrderStatus.CANCELLED,
      },
    })
    await this.prisma.confirmationLock.deleteMany({ where: { orderId: sibling.id, tenantId } })
    const remaining = await this.prisma.confirmationLock.findMany({
      where: {
        tenantId,
        agentUserId,
        kind: ConfirmationLockKind.SIBLING,
      },
      select: { orderId: true },
    })
    const relatedOrders = await this.relatedOrdersPayload(tenantId, current.order, remaining.map((s) => s.orderId))
    return { relatedOrders, relatedCount: relatedOrders.length }
  }

  /** Card extras (history + 48 h duplicates) must stay under 150 ms p95. */
  private logCardBudget(kind: string, startedAt: number) {
    const ms = Date.now() - startedAt
    const line = `confirmation.card ${kind} total=${ms}ms budget=150ms`
    if (ms >= 150) this.logger.warn(`SLOW ${line}`)
    else this.logger.log(line)
  }

  /** Search open / card must stay under 300 ms p95. */
  private logSearchOpenBudget(kind: string, startedAt: number) {
    const ms = Date.now() - startedAt
    const line = `confirmation.search-open ${kind} total=${ms}ms budget=300ms`
    if (ms >= 300) this.logger.warn(`SLOW ${line}`)
    else this.logger.log(line)
    return ms
  }

  private async sameNumberHistory(tenantId: string, orderId: string, phone: string | null | undefined) {
    const where = { tenantId, ...this.samePhoneWhere(phone), id: { not: orderId } }
    const [items, count, delivered, returned, refused, lastAttempt] = await Promise.all([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 12,
        select: {
          id: true,
          externalNumber: true,
          status: true,
          total: true,
          currency: true,
          createdAt: true,
          carrierStatusRaw: true,
        },
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.count({
        where: { ...where, status: { in: [OrderStatus.DELIVERED, OrderStatus.PAID] } },
      }),
      this.prisma.order.count({
        where: { ...where, status: { in: [OrderStatus.RETURNED, OrderStatus.RETURN_IN_TRANSIT] } },
      }),
      this.prisma.order.count({
        where: { ...where, status: OrderStatus.CANCELLED },
      }),
      this.prisma.confirmationAttempt.findFirst({
        where: {
          tenantId,
          undoneAt: null,
          order: { tenantId, ...this.samePhoneWhere(phone) },
        },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
    ])
    const bad = returned + refused
    const returnRate = count ? Math.round((bad / count) * 100) : 0
    return {
      ready: true as const,
      count,
      delivered,
      returned,
      refused,
      lastCallAt: lastAttempt?.createdAt.toISOString() ?? null,
      returnRate,
      highRisk: returnRate >= 40 && count >= 2,
      items: items.map((h) => ({
        id: h.id,
        externalNumber: h.externalNumber,
        status: h.status,
        total: Number(h.total),
        currency: h.currency,
        createdAt: h.createdAt.toISOString(),
        carrierStatusRaw: h.carrierStatusRaw,
      })),
    }
  }

  private async orderCard(
    tenantId: string,
    orderId: string,
    agentUserId: string,
    settingsIn?: TenantConfirmationSettingsDto,
    opts?: { lean?: boolean; allowAnyStatus?: boolean },
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: {
        connection: { select: { id: true, name: true, provider: true, externalAccountId: true } },
        boutique: { select: { id: true, name: true, logo: true, confirmationScript: true } },
        leadImportBatch: { select: { label: true } },
      },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    // Garde-fou : ne jamais servir une carte hors file (ex. SHIPPED sous lock zombie).
    // Search may open a delivered / cancelled order read-only: do not drop someone else's lock.
    if (!opts?.allowAnyStatus && !this.isCallScreenLockKeepable(order)) {
      await this.prisma.confirmationLock.deleteMany({ where: { orderId, tenantId } })
      throw new BadRequestException(
        apiMessage('confirmation.alreadyStatusLeftQueue', { orderStatus: order.status }),
      )
    }

    if (opts?.lean) {
      const lines = Array.isArray(order.lines) ? (order.lines as StoredOrderLine[]) : []
      const money = this.orderMoney(order, lines)
      const discountPcts = effectiveLineDiscountPcts(lines, { total: money.total, shippingFee: money.shippingFee })
      const cardT0 = Date.now()
      const phoneNorm = phoneNormalizedOf(order.customerPhone)
      const [undefinedKit, history, recentSamePhone, siblingLocks] = await Promise.all([
        this.hasUndefinedKit(tenantId, lines),
        this.sameNumberHistory(tenantId, order.id, order.customerPhone),
        this.recentSamePhone(tenantId, order.id, order.customerPhone),
        this.prisma.confirmationLock.findMany({
          where: {
            tenantId,
            agentUserId,
            kind: ConfirmationLockKind.SIBLING,
            expiresAt: { gt: new Date() },
            ...(phoneNorm ? { phoneNormalized: phoneNorm } : {}),
          },
          select: { orderId: true },
        }),
      ])
      const relatedOrders = await this.relatedOrdersPayload(
        tenantId,
        order,
        siblingLocks.map((s) => s.orderId),
      )
      this.logCardBudget('lean-card', cardT0)
      return {
        empty: false as const,
        order: {
          hasUndefinedKit: undefinedKit,
          id: order.id,
          externalNumber: order.externalNumber,
          status: order.status,
          source: order.source,
          isLead: order.isLead === true,
          leadCampaign: order.leadImportBatch?.label ?? null,
          connection: order.connection,
          boutique: order.boutique,
          createdAt: order.createdAt.toISOString(),
          updatedAt: order.updatedAt.toISOString(),
          attemptCount: order.attemptCount,
          recallCount: order.recallCount ?? 0,
          maxAttempts: 5,
          maxRecalls: 5,
          needsReviewAt: order.needsReviewAt?.toISOString() ?? null,
          callbackAt: order.callbackAt?.toISOString() ?? null,
          deliveryNotBefore: dayOf(order.deliveryNotBefore),
          recallTask: isRecallTask(order),
          externalChangedAt: order.externalChangedAt?.toISOString() ?? null,
          attempts: [],
          slaBreach: false,
          customerName: order.customerName,
          phone: formatTnPhoneDisplay(order.customerPhone),
          phoneE164: order.customerPhone,
          phone2: order.customerPhone2 ? formatTnPhoneDisplay(order.customerPhone2) : null,
          phone2E164: order.customerPhone2 ?? null,
          shippingAddress: order.shippingAddress,
          shippingGov: order.shippingGov,
          shippingCity: order.shippingCity,
          shippingLocality: order.shippingLocality,
          shippingLandmark: order.shippingLandmark,
          shippingZip: order.shippingZip,
          customerAddressRaw: order.customerAddressRaw,
          shippingNotes: order.shippingNotes,
          deliveryNote: order.deliveryNote?.trim() || order.shippingNotes?.trim() || null,
          internalNote: order.internalNote ?? null,
          trackingNumber: order.trackingNumber ?? null,
          carrier: order.carrier ?? null,
          carrierStatusRaw: order.carrierStatusRaw ?? null,
          packageOpen: order.packageOpen ?? null,
          promoCode: order.promoCode,
          currency: order.currency,
          isCod: order.isCod,
          discountLabel: orderDiscountLabel(lines),
          originalUnits: originalUnitsByProduct(originalsOf(order.originalLines, lines)),
          lines: lines.map((l, i) => ({
            title: displayProductTitle(l.catalogTitle || l.title, l.variantTitle),
            variantTitle: l.variantTitle ?? null,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            imageUrl: l.catalogImageUrl || l.imageUrl || null,
            lineTotal: Number(l.quantity) * Number(l.unitPrice),
            discountPct: discountPcts[i] ?? 0,
            discountAmount: lineDiscountAmount(l, discountPcts[i] ?? 0),
            variantId: l.variantId ?? null,
            productId: l.productId ?? null,
            mappingStatus: l.mappingStatus ?? (l.variantId ? 'MAPPED' : 'UNMAPPED'),
            lineType: l.lineType ?? 'PRODUCT',
            ...(l.source ? { source: l.source } : {}),
            ...(l.isBundle
              ? { isBundle: true as const, bundleComponents: l.bundleComponents ?? [] }
              : {}),
          })),
          subtotal: money.subtotal,
          shippingFee: money.shippingFee,
          shippingFeeEdited: (order.tags ?? []).includes(SHIPPING_EDITED_TAG),
          total: money.total,
          relatedOrders,
          relatedCount: relatedOrders.length,
          ...this.phoneDupPayload(recentSamePhone),
          history,
        },
        prefetch: null,
      }
    }

    const lines = Array.isArray(order.lines) ? (order.lines as StoredOrderLine[]) : []
    const money = this.orderMoney(order, lines)
    const discountPcts = effectiveLineDiscountPcts(lines, { total: money.total, shippingFee: money.shippingFee })
    const subtotal = money.subtotal
    const shippingFee = money.shippingFee
    const ageMs = Date.now() - order.createdAt.getTime()

    const variantIds = [
      ...new Set(lines.map((l) => l.variantId).filter((id): id is string => Boolean(id))),
    ]
    const phoneNorm = phoneNormalizedOf(order.customerPhone)
    const samePhoneWhere = samePhoneLookupWhere(order.customerPhone)

    const cardT0 = Date.now()
    const [variants, history, attempts, siblingLocks, recentSamePhone, settings, undefinedKit] =
      await Promise.all([
        variantIds.length
          ? this.prisma.variant.findMany({
              where: { id: { in: variantIds }, tenantId },
              select: {
                id: true,
                title: true,
                imageUrl: true,
                productId: true,
                product: { select: { id: true, title: true, imageUrl: true } },
              },
            })
          : Promise.resolve([] as Array<{
              id: string
              title: string | null
              imageUrl: string | null
              productId: string
              product: { id: string; title: string; imageUrl: string | null }
            }>),
        this.prisma.order.findMany({
          where: {
            tenantId,
            ...samePhoneWhere,
            id: { not: order.id },
          },
          orderBy: { createdAt: 'desc' },
          take: 12,
          select: {
            id: true,
            externalNumber: true,
            status: true,
            total: true,
            currency: true,
            createdAt: true,
            carrierStatusRaw: true,
          },
        }),
        this.prisma.confirmationAttempt.findMany({
          where: { orderId, tenantId, undoneAt: null },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
        this.prisma.confirmationLock.findMany({
          where: {
            tenantId,
            agentUserId,
            kind: ConfirmationLockKind.SIBLING,
            expiresAt: { gt: new Date() },
            ...(phoneNorm ? { phoneNormalized: phoneNorm } : {}),
          },
          select: { orderId: true },
        }),
        this.recentSamePhone(tenantId, order.id, order.customerPhone),
        settingsIn ? Promise.resolve(settingsIn) : this.getSettings(tenantId),
        this.hasUndefinedKit(tenantId, lines),
      ])

    const slaBreach =
      order.status === OrderStatus.PENDING && ageMs > slaMsFromHours(settings.slaHours)

    const catalogByVariant = new Map<
      string,
      { title: string; imageUrl: string | null; productId: string }
    >()
    for (const v of variants) {
      catalogByVariant.set(v.id, {
        title: v.product.title + (v.title ? ` — ${v.title}` : ''),
        imageUrl: v.imageUrl || v.product.imageUrl || null,
        productId: v.productId,
      })
    }

    const historyIds = history.map((h) => h.id)
    const actorNameByOrderId = new Map<string, string>()
    if (historyIds.length) {
      const actorUserIdByOrder = new Map<string, string>()
      // Préférer l’agent qui a confirmé ; sinon dernière transition avec acteur
      const statusRows = await this.prisma.orderStatusHistory.findMany({
        where: {
          orderId: { in: historyIds },
          actorUserId: { not: null },
        },
        orderBy: { createdAt: 'desc' },
        select: { orderId: true, actorUserId: true, toStatus: true },
      })
      const lastActor = new Map<string, string>()
      const confirmedActor = new Map<string, string>()
      for (const row of statusRows) {
        if (!row.actorUserId) continue
        if (!lastActor.has(row.orderId)) lastActor.set(row.orderId, row.actorUserId)
        if (row.toStatus === OrderStatus.CONFIRMED && !confirmedActor.has(row.orderId)) {
          confirmedActor.set(row.orderId, row.actorUserId)
        }
      }
      for (const id of historyIds) {
        const uid = confirmedActor.get(id) ?? lastActor.get(id)
        if (uid) actorUserIdByOrder.set(id, uid)
      }

      const missing = historyIds.filter((id) => !actorUserIdByOrder.has(id))
      if (missing.length) {
        const confAttempts = await this.prisma.confirmationAttempt.findMany({
          where: { orderId: { in: missing }, tenantId, undoneAt: null },
          orderBy: { createdAt: 'desc' },
          select: { orderId: true, agentUserId: true },
        })
        for (const a of confAttempts) {
          if (!actorUserIdByOrder.has(a.orderId)) {
            actorUserIdByOrder.set(a.orderId, a.agentUserId)
          }
        }
      }

      const userIds = [...new Set(actorUserIdByOrder.values())]
      if (userIds.length) {
        const users = await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, fullName: true, email: true },
        })
        const nameById = new Map(
          users.map((u) => [u.id, u.fullName?.trim() || u.email?.split('@')[0] || 'Agent']),
        )
        for (const [oid, uid] of actorUserIdByOrder) {
          const name = nameById.get(uid)
          if (name) actorNameByOrderId.set(oid, name)
        }
      }
    }

    const relatedOrders = await this.relatedOrdersPayload(
      tenantId,
      order,
      siblingLocks.map((s) => s.orderId),
    )

    /** Au moins une autre commande même numéro en 48 h → alerte agent (même sans overlap produit). */
    const phoneDup = this.phoneDupPayload(recentSamePhone)

    const attemptAgentIds = [...new Set(attempts.map((a) => a.agentUserId))]
    const attemptAgents = attemptAgentIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: attemptAgentIds } },
          select: { id: true, fullName: true, email: true },
        })
      : []
    const attemptAgentName = new Map(
      attemptAgents.map((u) => [
        u.id,
        u.fullName?.trim() || u.email?.split('@')[0] || 'Agent',
      ]),
    )

    const cardResult = {
      empty: false as const,
      order: {
        id: order.id,
        hasUndefinedKit: undefinedKit,
        externalNumber: order.externalNumber,
        status: order.status,
        source: order.source,
        isLead: order.isLead === true,
        leadCampaign: order.leadImportBatch?.label ?? null,
        connection: order.connection,
        boutique: order.boutique,
        createdAt: order.createdAt.toISOString(),
        updatedAt: order.updatedAt.toISOString(),
        attemptCount: order.attemptCount,
        recallCount: order.recallCount ?? 0,
        maxAttempts: normalizeRelancePlan(settings.relancePlan ?? defaultRelancePlan()).maxAttempts,
        maxRecalls: normalizeRelancePlan(settings.relancePlan ?? defaultRelancePlan()).reportsMax,
        relancePlan: normalizeRelancePlan(settings.relancePlan ?? defaultRelancePlan()),
        needsReviewAt: order.needsReviewAt?.toISOString() ?? null,
        callbackAt: order.callbackAt?.toISOString() ?? null,
        /** « Livrer plus tard »: delivery from this day (YYYY-MM-DD). */
        deliveryNotBefore: dayOf(order.deliveryNotBefore),
        /** « Rappel avant envoi » card (confirmed, scheduled): outcomes OK / Décaler / Annuler. */
        recallTask: isRecallTask(order),
        /** Dernière modification reçue depuis la boutique connectée. */
        externalChangedAt: order.externalChangedAt?.toISOString() ?? null,
        attempts: attempts.map((a) => ({
          id: a.id,
          outcome: a.outcome,
          reason: a.reason,
          contactMade: a.contactMade === true,
          callbackAt: a.callbackAt?.toISOString() ?? null,
          createdAt: a.createdAt.toISOString(),
          agentUserId: a.agentUserId,
          agentName: attemptAgentName.get(a.agentUserId) ?? 'Agent',
        })),
        slaBreach,
        customerName: order.customerName,
        phone: formatTnPhoneDisplay(order.customerPhone),
        phoneE164: order.customerPhone,
        phone2: order.customerPhone2 ? formatTnPhoneDisplay(order.customerPhone2) : null,
        phone2E164: order.customerPhone2 ?? null,
        shippingAddress: order.shippingAddress,
        shippingGov: order.shippingGov,
        shippingCity: order.shippingCity,
        shippingLocality: order.shippingLocality,
        shippingLandmark: order.shippingLandmark,
        shippingZip: order.shippingZip,
        customerAddressRaw: order.customerAddressRaw,
        shippingNotes: order.shippingNotes,
        deliveryNote: order.deliveryNote?.trim() || order.shippingNotes?.trim() || null,
        internalNote: order.internalNote ?? null,
        trackingNumber: order.trackingNumber ?? null,
        carrier: order.carrier ?? null,
        carrierStatusRaw: order.carrierStatusRaw ?? null,
        packageOpen: order.packageOpen ?? null,
        promoCode: order.promoCode,
        currency: order.currency,
        isCod: order.isCod,
        discountLabel: orderDiscountLabel(lines),
        originalUnits: originalUnitsByProduct(originalsOf(order.originalLines, lines)),
        lines: lines.map((l, i) => {
          const catalog = l.variantId ? catalogByVariant.get(l.variantId) : undefined
          const rawTitle = l.catalogTitle || catalog?.title || l.title
          return {
            title: displayProductTitle(rawTitle, l.variantTitle),
            variantTitle: l.variantTitle ?? null,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            imageUrl: l.catalogImageUrl || l.imageUrl || catalog?.imageUrl || null,
            lineTotal: Number(l.quantity) * Number(l.unitPrice),
            discountPct: discountPcts[i] ?? 0,
            discountAmount: lineDiscountAmount(l, discountPcts[i] ?? 0),
            variantId: l.variantId ?? null,
            productId: l.productId ?? catalog?.productId ?? null,
            mappingStatus:
              l.mappingStatus ?? (l.variantId ? 'MAPPED' : 'UNMAPPED'),
            lineType: l.lineType ?? 'PRODUCT',
            ...(l.source ? { source: l.source } : {}),
            ...(l.isBundle
              ? {
                  isBundle: true as const,
                  bundleComponents: l.bundleComponents ?? [],
                }
              : {}),
          }
        }),
        subtotal: money.subtotal,
        shippingFee: money.shippingFee,
        shippingFeeEdited: (order.tags ?? []).includes(SHIPPING_EDITED_TAG),
        total: money.total,
        relatedOrders,
        relatedCount: relatedOrders.length,
        probableDuplicate: phoneDup.probableDuplicate,
        phoneOrdersIn48h: phoneDup.phoneOrdersIn48h,
        history: {
          ...(await this.sameNumberHistory(tenantId, order.id, order.customerPhone)),
          items: history.map((h) => ({
            id: h.id,
            externalNumber: h.externalNumber,
            status: h.status,
            total: Number(h.total),
            currency: h.currency,
            createdAt: h.createdAt.toISOString(),
            actorName: actorNameByOrderId.get(h.id) ?? null,
            carrierStatusRaw: h.carrierStatusRaw,
          })),
        },
        lockedByMe: true,
        agentUserId,
      },
    }
    this.logCardBudget('full', cardT0)
    return cardResult
  }

  /**
   * DB-backed money fields — one source of truth for queue card + order list.
   * The stored shipping fee is the channel's shipping line (0 = free shipping) or the fee set at manual creation /
   * removed by an agent: it is never re-injected here, so the COD total always equals the stored order total.
   */
  private async hasUndefinedKit(tenantId: string, lines: StoredOrderLine[]) {
    if (!this.kitCandidates) return false
    const vids = lines
      .filter((l) => l.variantId && l.lineType !== 'CUSTOM' && !(l.isBundle && l.bundleComponents?.length))
      .map((l) => l.variantId!)
    if (!vids.length) return false
    const blocked = await this.kitCandidates.undefinedKitVariantIds(tenantId, vids)
    return lines.some(
      (l) =>
        l.variantId &&
        blocked.has(l.variantId) &&
        !(l.isBundle && l.bundleComponents?.length) &&
        l.lineType !== 'CUSTOM',
    )
  }

  private orderMoney(
    order: { shippingFee: Prisma.Decimal | number; total: Prisma.Decimal | number },
    lines: StoredOrderLine[],
  ): { subtotal: number; shippingFee: number; total: number } {
    const subtotal = lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitPrice), 0)
    let shippingFee = Number(order.shippingFee)
    let total = Number(order.total)
    if (!Number.isFinite(shippingFee) || shippingFee < 0) shippingFee = 0
    if (!Number.isFinite(total)) total = Math.round((subtotal + shippingFee) * 1000) / 1000
    return {
      subtotal: Math.round(subtotal * 1000) / 1000,
      shippingFee: Math.round(shippingFee * 1000) / 1000,
      total: Math.round(total * 1000) / 1000,
    }
  }

  /** Rappels programmés (à venir + en retard), optionnellement filtrés « planifiés par moi ». */
  async listScheduledCallbacks(
    tenantId: string,
    opts?: { scheduledByUserId?: string; take?: number; boutiqueIds?: string[]; boutiqueId?: string },
  ) {
    const now = new Date()
    const hourAhead = new Date(now.getTime() + 60 * 60 * 1000)
    const take = Math.min(100, Math.max(1, opts?.take ?? 80))
    const boutiqueExtra: Prisma.OrderWhereInput[] = []
    if (opts?.boutiqueIds) boutiqueExtra.push({ boutiqueId: { in: opts.boutiqueIds } })
    else if (opts?.boutiqueId) boutiqueExtra.push({ boutiqueId: opts.boutiqueId })

    const rows = await this.prisma.order.findMany({
      where: {
        AND: [
          { tenantId },
          { isCod: true },
          claimableBaseWhere(),
          {
            status: { in: [OrderStatus.PENDING, OrderStatus.POSTPONED] },
            OR: [
              { callbackAt: { not: null } },
              // Stuck POSTPONED without callback — show as overdue on the calendar.
              { status: OrderStatus.POSTPONED, callbackAt: null },
            ],
          },
          ...boutiqueExtra,
          ...(opts?.scheduledByUserId
            ? [
                {
                  confirmationAttempts: {
                    some: { agentUserId: opts.scheduledByUserId, undoneAt: null },
                  },
                } satisfies Prisma.OrderWhereInput,
              ]
            : []),
        ],
      },
      orderBy: [{ callbackAt: 'asc' }, { updatedAt: 'asc' }],
      take,
      select: {
        id: true,
        externalNumber: true,
        customerName: true,
        customerPhone: true,
        callbackAt: true,
        attemptCount: true,
        total: true,
        currency: true,
        status: true,
        confirmationAttempts: {
          where: { undoneAt: null },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            agentUserId: true,
            outcome: true,
            createdAt: true,
          },
        },
      },
    })

    const schedulerIds = [
      ...new Set(
        rows
          .map((r) => r.confirmationAttempts[0]?.agentUserId)
          .filter((id): id is string => Boolean(id)),
      ),
    ]
    const users = schedulerIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: schedulerIds } },
          select: { id: true, fullName: true, email: true },
        })
      : []
    const nameById = new Map(
      users.map((u) => [u.id, u.fullName?.trim() || u.email?.split('@')[0] || 'Agent']),
    )

    const isOverdue = (at: Date | null) => !at || at <= now
    const overdue = rows.filter((r) => isOverdue(r.callbackAt)).length
    const dueNextHour = rows.filter(
      (r) => r.callbackAt && r.callbackAt > now && r.callbackAt <= hourAhead,
    ).length

    return {
      overdue,
      dueNextHour,
      items: rows.map((r) => {
        const last = r.confirmationAttempts[0]
        const at = r.callbackAt ?? now
        return {
          id: r.id,
          externalNumber: r.externalNumber,
          customerName: r.customerName,
          phone: formatTnPhoneDisplay(r.customerPhone),
          callbackAt: at.toISOString(),
          attemptCount: r.attemptCount,
          total: Number(r.total),
          currency: r.currency,
          status: r.status,
          overdue: isOverdue(r.callbackAt),
          scheduledByUserId: last?.agentUserId ?? null,
          scheduledByName: last?.agentUserId
            ? nameById.get(last.agentUserId) ?? null
            : null,
        }
      }),
    }
  }

  async myCallbacks(tenantId: string, agentUserId: string) {
    const p = await this.getPrefs(tenantId, agentUserId)
    const all = await this.listScheduledCallbacks(tenantId, {
      boutiqueIds: p.boutiqueIds,
      boutiqueId: p.boutiqueId,
    })
    const items = all.items.filter((i) => i.scheduledByUserId === agentUserId)
    const now = Date.now()
    const hourAhead = now + 60 * 60 * 1000
    return {
      overdue: items.filter((i) => new Date(i.callbackAt).getTime() <= now).length,
      dueNextHour: items.filter((i) => {
        const t = new Date(i.callbackAt).getTime()
        return t > now && t <= hourAhead
      }).length,
      items,
    }
  }

  private eligibleWhere(
    tenantId: string,
    prefs: ConfirmationPrefs,
    lockedIds: string[],
    settings?: TenantConfirmationSettingsDto,
  ): Prisma.OrderWhereInput {
    const now = new Date()
    const and: Prisma.OrderWhereInput[] = [
      { tenantId },
      { isCod: true },
      { unreachableAt: null },
      { needsReviewAt: null },
      { NOT: { tags: { has: 'confirmation:shipper' } } },
      { NOT: { tags: { has: 'import_cancelled' } } },
      { NOT: { tags: { has: 'import_cancelled' } } },
      {
        OR: [
          { boutiqueId: null },
          { boutique: { confirmationBy: { not: 'PROVIDER' } } },
        ],
      },
      claimableStatusDueWhere(now),
    ]
    if (lockedIds.length) and.push({ id: { notIn: lockedIds } })

    if (prefs.priority === 'callbacks') {
      and.push({ callbackAt: { lte: now } })
    } else if (prefs.priority === 'sla') {
      const slaH = Math.max(1, Math.round(settings?.slaHours || 24))
      and.push({
        status: OrderStatus.PENDING,
        createdAt: { lte: new Date(Date.now() - slaH * 3600_000) },
      })
    } else if (prefs.priority === 'new') {
      and.push({
        status: OrderStatus.PENDING,
        attemptCount: 0,
        callbackAt: null,
      })
    }

    if (prefs.boutiqueIds) and.push({ boutiqueId: { in: prefs.boutiqueIds } })
    else if (prefs.boutiqueId) and.push({ boutiqueId: prefs.boutiqueId })

    if (settings?.allowAgentFilters) {
      if (prefs.connectionId) and.push({ connectionId: prefs.connectionId })
      if (prefs.source) and.push({ source: prefs.source })
      if (prefs.governorate) {
        and.push({ shippingGov: { equals: prefs.governorate, mode: 'insensitive' } })
      }
      if (prefs.amountMin != null) and.push({ total: { gte: prefs.amountMin } })
      if (prefs.amountMax != null) and.push({ total: { lte: prefs.amountMax } })
      if (prefs.attemptsMax != null) and.push({ attemptCount: { lte: prefs.attemptsMax } })
    }

    const q = prefs.q?.trim()
    if (q) {
      const digits = phoneSearchDigits(q)
      and.push({
        OR: [
          { customerName: { contains: q, mode: 'insensitive' } },
          { externalNumber: { contains: q, mode: 'insensitive' } },
          { id: { contains: q } },
          ...(digits
            ? [
                { customerPhone: { contains: digits } },
                { customerPhone: { contains: normalizeTnPhone(q) } },
              ]
            : []),
        ],
      })
    }

    return { AND: and }
  }

  /**
   * Commandes que le claim peut servir à cet agent : mêmes exclusions que claimOneAtomic
   * (à revoir, verrou commande, numéro en cours chez un collègue) — sinon « en attente »
   * annonce des commandes qu’aucun /next ne servira.
   */
  private async countEligible(
    tenantId: string,
    agentUserId: string,
    prefs: ConfirmationPrefs,
    opts?: { skipSweep?: boolean; settings?: TenantConfirmationSettingsDto },
  ) {
    if (!opts?.skipSweep) await this.releaseExpiredLocksThrottled()
    const settings = opts?.settings ?? (await this.getSettingsCached(tenantId))
    const now = new Date()
    // Exclude live locks via 1:1 relation (no findMany of all lock ids).
    const phoneLocks = await this.prisma.confirmationPhoneLock.findMany({
      where: { tenantId, expiresAt: { gt: now }, agentUserId: { not: agentUserId } },
      select: { phoneNormalized: true },
    })
    const where = this.eligibleWhere(tenantId, prefs, [], settings)
    ;(where.AND as Prisma.OrderWhereInput[]).push({
      OR: [
        { confirmationLock: { is: null } },
        { confirmationLock: { is: { expiresAt: { lte: now } } } },
      ],
    })
    const coolingPhones = await this.prisma.$queryRaw<Array<{ phone: string }>>`
      SELECT DISTINCT oa."phoneNormalized" AS phone
      FROM "ConfirmationAttempt" ca
      INNER JOIN "Order" oa ON oa.id = ca."orderId"
      WHERE ca."tenantId" = ${tenantId}
        AND ca."undoneAt" IS NULL
        AND ca.outcome IN ('busy', 'no_answer', 'phone_off', 'rejected')
        AND ca."callbackAt" IS NOT NULL
        AND ca."callbackAt" > ${now}
        AND oa."phoneNormalized" IS NOT NULL
    `
    const cooling = coolingPhones.map((row) => row.phone).filter(Boolean)
    if (cooling.length) {
      ;(where.AND as Prisma.OrderWhereInput[]).push({
        NOT: { phoneNormalized: { in: cooling } },
      })
    }
    const busyPhones = phoneLocks
      .map((p) => p.phoneNormalized.replace(/\D/g, '').slice(-8))
      .filter((p) => p.length === 8)
    if (busyPhones.length) {
      ;(where.AND as Prisma.OrderWhereInput[]).push({
        NOT: { OR: busyPhones.map((p) => ({ customerPhone: { endsWith: p } })) },
      })
    }
    return this.prisma.order.count({ where })
  }

  private async getPrefs(tenantId: string, agentUserId: string): Promise<ConfirmationPrefs> {
    const m = await this.getMembership(tenantId, agentUserId)
    return this.prefsFromMembership(tenantId, agentUserId, m)
  }

  private async prefsFromMembership(
    tenantId: string,
    agentUserId: string,
    m: Awaited<ReturnType<ConfirmationService['getMembership']>>,
  ): Promise<ConfirmationPrefs> {
    const raw = m.confirmationPrefs
    const prefs: ConfirmationPrefs =
      raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...(raw as ConfirmationPrefs) } : {}
    delete prefs.boutiqueIds
    if (this.stores) {
      // Store scope enforced on every queue query: switcher store ∩ allowed stores.
      // OWNER/TENANT_ADMIN → scope.all with no DB hit.
      const scope = await this.stores.scopeFor({ tenantId, userId: agentUserId, role: m.role })
      let ids: string[] | undefined
      try {
        ids = this.stores.resolve(scope, prefs.boutiqueId ?? m.selectedBoutiqueId)
      } catch {
        ids = this.stores.resolve(scope)
      }
      if (ids) prefs.boutiqueIds = ids
    }
    const key = `${tenantId}:${agentUserId}`
    if (this.cachesEnabled()) this.prefsCache.set(key, { at: Date.now(), value: prefs })
    return prefs
  }

  private activeSession(tenantId: string, agentUserId: string) {
    return this.prisma.confirmationSession.findFirst({
      where: { tenantId, agentUserId, endedAt: null },
      orderBy: { startedAt: 'desc' },
    })
  }

  private async requireActiveSession(tenantId: string, agentUserId: string) {
    const key = `${tenantId}:${agentUserId}`
    if (this.cachesEnabled()) {
      const hit = this.sessionCache.get(key)
      if (hit && Date.now() - hit.at < ConfirmationService.SESSION_TTL_MS && hit.value) {
        return hit.value
      }
    }
    const s = await this.activeSession(tenantId, agentUserId)
    if (!s) throw new BadRequestException(apiMessage('confirmation.noActiveSession'))
    if (this.cachesEnabled()) this.sessionCache.set(key, { at: Date.now(), value: s })
    return s
  }

  private async releaseExpiredLocks() {
    await this.releaseExpiredLocksThrottled(true)
  }

  private async releaseExpiredLocksThrottled(force = false) {
    const now = Date.now()
    if (!force && now - this.lastLockSweepAt < ConfirmationService.SWEEP_TTL_MS) return
    this.lastLockSweepAt = now
    await this.claim.releaseExpired()
  }

  /** Call-screen lock: confirmation stage (any callback time), or a held recall-before-ship. */
  private isCallScreenLockKeepable(order: {
    status: OrderStatus
    callbackAt?: Date | null
    needsReviewAt?: Date | null
    deliveryNotBefore?: Date | null
    scheduleReleasedAt?: Date | null
    recallBeforeShip?: boolean
  }): boolean {
    return isCallScreenLockKeepable(order)
  }

  /**
   * Drop the lock only when the order has left the confirmation stage
   * (CONFIRMED / CANCELLED / SHIPPED…), not because a callback is still in the future.
   */
  private async dropLockIfOrderNotEligible(lock: {
    orderId: string
    tenantId: string
  }): Promise<boolean> {
    const order = await this.prisma.order.findFirst({
      where: { id: lock.orderId, tenantId: lock.tenantId },
      select: { status: true, callbackAt: true, needsReviewAt: true, ...RECALL_TASK_SELECT },
    })
    if (order && this.isCallScreenLockKeepable(order)) return false

    // PK = orderId (pas de champ id)
    await this.prisma.confirmationLock.deleteMany({ where: { orderId: lock.orderId } })
    this.queueEvents.notifyOrderAvailable(lock.tenantId, {
      reason: 'lock_released',
      orderId: lock.orderId,
    })
    return true
  }
}

function parseLeanCancelReason(reason?: string | null): OrderCancelReason {
  const raw = reason?.trim().toLowerCase() ?? ''
  if (raw === 'duplicate') return OrderCancelReason.DUPLICATE
  if (raw === 'fake_number' || raw === 'wrong_number' || raw === 'fraud') return OrderCancelReason.FRAUD
  if (raw === 'product_unavailable' || raw === 'out_of_stock') return OrderCancelReason.OUT_OF_STOCK
  if (raw === 'prix' || raw === 'price_refuse' || raw === 'pricing') return OrderCancelReason.PRICING
  if (raw === 'customer' || raw === 'client') return OrderCancelReason.CUSTOMER
  const code = (reason ?? '').split(':')[0]!.trim().toUpperCase()
  if ((Object.values(OrderCancelReason) as string[]).includes(code)) return code as OrderCancelReason
  return OrderCancelReason.OTHER
}
