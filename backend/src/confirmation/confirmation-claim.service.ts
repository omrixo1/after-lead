import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common'
import {
  AgentPresenceStatus,
  AppConnectionStatus,
  ConfirmationLockKind,
  OrderStatus,
  Prisma,
  type ConfirmationSession,
} from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { normalizeTnPhone } from '../apps/core/normalized-order'
import { jobTenantIds } from '../common/jobs-scope'
import { dbTrafficMeter } from '../prisma/db-traffic-meter'
import { PrismaService } from '../prisma/prisma.service'
import { AgentScoreService } from './agent-score.service'
import { ConfirmationQueueEventsService } from './confirmation-queue-events.service'
import type { AgentPrioritySettings } from './agent-priority'
import { resolveAgentPrioritySettings } from './agent-priority'
import {
  CLAIM_SQL_NOW,
  blockedNeedsReviewSql,
  claimableBaseExclusionsSql,
  claimableBaseWhere,
  claimableStatusDueSql,
  claimableStatusDueWhere,
  claimableWhereSql,
  isStatusDueNow,
  noContactPhoneCooldownSql,
  recallTaskSql,
  scheduledLaterSql,
} from './confirmation-claimable'
import {
  LOCK_TTL_MS,
  MATCHER_KEYS,
  PREFETCH_TTL_MS,
  type InactiveFallback,
  computeClaimTier,
  enabledMatchers,
  resolvePriorityParams,
  type ConfirmationPrefs,
  type PriorityCriterionKey,
  type TenantConfirmationSettingsDto,
} from './confirmation.types'
import {
  LOCK_SQL_NOW,
  atomicUpsertOrderLock,
  atomicUpsertPhoneLock,
  holderDisplayName,
  readLockHolder,
  recordLockRelease,
} from './confirmation-lock'

type ClaimRow = {
  id: string
  customer_phone: string
  claim_tier?: number
  connection_id?: string | null
  shipping_gov?: string | null
  total_amount?: number
  /** Lean card fields from claim CTE (avoids a second Order round-trip). */
  external_number?: string | null
  status?: string
  customer_name?: string | null
  customer_phone2?: string | null
  shipping_address?: string | null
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
  boutique_id?: string | null
  is_lead?: boolean | null
  lead_campaign?: string | null
  /** Other open orders of the same customer (candidates, filtered by normalized phone in JS). */
  sibling_rows?: Array<{ id: string; phone: string }> | null
}

@Injectable()
export class ConfirmationClaimService {
  private readonly logger = new Logger(ConfirmationClaimService.name)

  /**
   * Bound as $2. Keep AT TIME ZONE 'UTC' for parity with historical claim SQL /
   * soft-prefer comparisons (callback stickiness e2e).
   */
  private readonly sqlNow = CLAIM_SQL_NOW
  /** Lock expiry comparisons use the DB clock. */
  private readonly lockSqlNow = LOCK_SQL_NOW

  /** « Rappel avant envoi »: a confirmed order scheduled for later, its recall due (the day before release). */
  private readonly recallTaskSql = recallTaskSql(this.sqlNow)

  private readonly statusDueSql = claimableStatusDueSql(this.sqlNow)
  private readonly noContactCooldownSql = noContactPhoneCooldownSql(this.sqlNow)

  constructor(
    private readonly prisma: PrismaService,
    private readonly agentScores: AgentScoreService,
    private readonly queueEvents: ConfirmationQueueEventsService,
  ) {}

  /** Expression SQL « commande prioritaire agents » (null = aucune règle active). */
  private priorityExprSql(ap: AgentPrioritySettings): string | null {
    const parts: string[] = []
    if (ap.highValueEnabled) parts.push(`o.total >= ${Number(ap.highValueMinTnd) || 0}`)
    if (ap.freshEnabled) {
      parts.push(
        `o."createdAt" >= ${this.sqlNow} - INTERVAL '${Math.round(ap.freshMinutes)} minutes'`,
      )
    }
    if (ap.channelsEnabled && ap.channelIds.length > 0) {
      const ids = ap.channelIds.map((id) => `'${id.replace(/'/g, "''")}'`).join(', ')
      parts.push(`o."connectionId" IN (${ids})`)
    }
    return parts.length > 0 ? `(${parts.join(' OR ')})` : null
  }

  /**
   * Priorisation des agents en file partagée :
   * - tier A : les commandes prioritaires passent en tête de file ;
   * - autres tiers : elles sont masquées pendant `fallbackSeconds`,
   *   puis deviennent accessibles à tous (jamais d'attente bloquante).
   */
  private async agentGateSql(args: {
    tenantId: string
    agentUserId: string
    settings: TenantConfirmationSettingsDto
  }): Promise<{ filterSql: string; orderPrefix: string }> {
    const ap = resolveAgentPrioritySettings(args.settings.agentPriority)
    if (!ap.enabled) return { filterSql: '', orderPrefix: '' }
    const expr = this.priorityExprSql(ap)
    if (!expr) return { filterSql: '', orderPrefix: '' }
    const tier = await this.agentScores.tierOf(args.tenantId, args.agentUserId)
    if (tier === 'A') {
      return { filterSql: '', orderPrefix: `(CASE WHEN ${expr} THEN 0 ELSE 1 END) ASC, ` }
    }
    return {
      filterSql: `AND NOT (${expr} AND o."createdAt" > ${this.sqlNow} - INTERVAL '${Math.round(ap.fallbackSeconds)} seconds')`,
      orderPrefix: '',
    }
  }

  /** Libère les verrous expirés et réveille les agents inactifs des tenants concernés. */
  async releaseExpired(opts?: { jobScope?: boolean }) {
    // Cron only: dev machines restrict to JOBS_TENANT_ALLOWLIST (see jobs-scope).
    const tenantIds = opts?.jobScope ? await jobTenantIds(this.prisma) : null
    if (tenantIds && !tenantIds.length) return { locks: 0, phones: 0 }
    const tenantSql =
      tenantIds && tenantIds.length
        ? `AND "tenantId" IN (${tenantIds.map((_, i) => `$${i + 1}`).join(', ')})`
        : ''
    const params = tenantIds ?? []
    const expired = await this.prisma.$queryRawUnsafe<Array<{ tenantId: string }>>(
      `SELECT DISTINCT "tenantId" FROM "ConfirmationLock" WHERE "expiresAt" < NOW() ${tenantSql}`,
      ...params,
    )
    const locks = await this.prisma.$queryRawUnsafe<Array<{ orderId: string }>>(
      `DELETE FROM "ConfirmationLock" WHERE "expiresAt" < NOW() ${tenantSql} RETURNING "orderId"`,
      ...params,
    )
    const phones = await this.prisma.$queryRawUnsafe<Array<{ id: string }>>(
      `DELETE FROM "ConfirmationPhoneLock" WHERE "expiresAt" < NOW() ${tenantSql} RETURNING id`,
      ...params,
    )
    if (locks.length > 0) {
      for (const { tenantId } of expired) {
        this.queueEvents.notifyOrderAvailable(tenantId, { reason: 'lock_released' })
      }
    }
    return { locks: locks.length, phones: phones.length }
  }

  async releaseAgentLocks(args: {
    tenantId: string
    agentUserId: string
    sessionId?: string
  }) {
    const whereLock: Prisma.ConfirmationLockWhereInput = {
      tenantId: args.tenantId,
      agentUserId: args.agentUserId,
    }
    const wherePhone: Prisma.ConfirmationPhoneLockWhereInput = {
      tenantId: args.tenantId,
      agentUserId: args.agentUserId,
    }
    const held = await this.prisma.confirmationLock.findMany({
      where: whereLock,
      select: { orderId: true, agentUserId: true },
    })
    const actor = await this.prisma.user.findUnique({
      where: { id: args.agentUserId },
      select: { fullName: true, email: true },
    })
    const releasedByName = holderDisplayName(actor?.fullName, actor?.email)
    await this.prisma.$transaction(async (tx) => {
      for (const lock of held) {
        await recordLockRelease(tx, {
          tenantId: args.tenantId,
          orderId: lock.orderId,
          previousAgentUserId: lock.agentUserId,
          releasedByUserId: args.agentUserId,
          releasedByName,
          source: 'agent',
        })
      }
      await tx.confirmationLock.deleteMany({ where: whereLock })
      await tx.confirmationPhoneLock.deleteMany({ where: wherePhone })
    })
  }

  /**
   * Claim atomique : SELECT … FOR UPDATE SKIP LOCKED + locks CURRENT/SIBLING + PhoneLock + PREFETCH.
   * Retourne l’orderId CURRENT (ou null si file vide).
   */
  /**
   * One CURRENT (and one PREFETCH) per agent — partial unique indexes
   * ConfirmationLock_agent_current_uidx / _prefetch_uidx. Multi-tab must
   * share the same locks (adopt sessionId), never create a second CURRENT.
   */
  async adoptAgentLocks(agentUserId: string, sessionId: string, tenantId?: string) {
    if (tenantId) {
      await this.prisma.$executeRawUnsafe(
        `UPDATE "ConfirmationLock" SET "sessionId" = $3 WHERE "agentUserId" = $1 AND "tenantId" = $2 AND "expiresAt" > NOW()`,
        agentUserId,
        tenantId,
        sessionId,
      )
      await this.prisma.$executeRawUnsafe(
        `UPDATE "ConfirmationPhoneLock" SET "sessionId" = $3 WHERE "agentUserId" = $1 AND "tenantId" = $2 AND "expiresAt" > NOW()`,
        agentUserId,
        tenantId,
        sessionId,
      )
      return
    }
    await this.prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationLock" SET "sessionId" = $2 WHERE "agentUserId" = $1 AND "expiresAt" > NOW()`,
      agentUserId,
      sessionId,
    )
    await this.prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationPhoneLock" SET "sessionId" = $2 WHERE "agentUserId" = $1 AND "expiresAt" > NOW()`,
      agentUserId,
      sessionId,
    )
  }

  /** Lock one specific claimable order for this agent (Commandes « Appeler »). */
  async claimSpecific(args: {
    tenantId: string
    agentUserId: string
    session: ConfirmationSession
    orderId: string
  }): Promise<{
    currentOrderId: string | null
    prefetchedOrderId: string | null
    leanRow?: ClaimRow | null
    siblingOrderIds?: string[]
  }> {
    const now = new Date()
    const order = await this.prisma.order.findFirst({
      where: {
        id: args.orderId,
        tenantId: args.tenantId,
        isCod: true,
        AND: [claimableBaseWhere(), claimableStatusDueWhere(now)],
      },
      select: {
        id: true,
        customerPhone: true,
        externalNumber: true,
        status: true,
        customerName: true,
        customerPhone2: true,
        shippingAddress: true,
        shippingGov: true,
        shippingCity: true,
        shippingLocality: true,
        shippingLandmark: true,
        shippingZip: true,
        customerAddressRaw: true,
        shippingNotes: true,
        deliveryNote: true,
        internalNote: true,
        currency: true,
        isCod: true,
        shippingFee: true,
        total: true,
        lines: true,
        tags: true,
        createdAt: true,
        updatedAt: true,
        attemptCount: true,
        source: true,
        isLead: true,
        leadImportBatch: { select: { label: true } },
        callbackAt: true,
        deliveryNotBefore: true,
        scheduleReleasedAt: true,
        recallBeforeShip: true,
      },
    })
    if (!order) {
      throw new BadRequestException(apiMessage('confirmation.alreadyStatusLeftQueue', { orderStatus: '—' }))
    }

    const phone = normalizeTnPhone(order.customerPhone)
    await this.adoptAgentLocks(args.agentUserId, args.session.id, args.tenantId)
    const claimed = await this.prisma.$transaction(async (tx) => {
      if (phone) {
        const gotPhone = await atomicUpsertPhoneLock(tx, {
          tenantId: args.tenantId,
          phoneNormalized: phone,
          agentUserId: args.agentUserId,
          sessionId: args.session.id,
          ttlMs: LOCK_TTL_MS,
        })
        if (!gotPhone) return false
      }
      const row = await atomicUpsertOrderLock(tx, {
        orderId: order.id,
        tenantId: args.tenantId,
        agentUserId: args.agentUserId,
        sessionId: args.session.id,
        kind: ConfirmationLockKind.CURRENT,
        phoneNormalized: phone,
        ttlMs: LOCK_TTL_MS,
      })
      if (!row) return false
      await tx.confirmationLock.deleteMany({
        where: {
          tenantId: args.tenantId,
          agentUserId: args.agentUserId,
          kind: ConfirmationLockKind.CURRENT,
          orderId: { not: order.id },
        },
      })
      return true
    })
    if (!claimed) {
      const holder = await readLockHolder(this.prisma, order.id)
      const name = holderDisplayName(holder?.holderName, holder?.holderEmail)
      this.logger.warn(
        `lock_taken agent=${args.agentUserId} order=${order.id} reason=claimSpecific by=${holder?.agentUserId ?? 'unknown'}`,
      )
      throw new ConflictException(apiMessage('confirmation.orderTakenBy', { name }))
    }

    const leanRow: ClaimRow = {
      id: order.id,
      customer_phone: order.customerPhone,
      external_number: order.externalNumber,
      status: order.status,
      customer_name: order.customerName,
      customer_phone2: order.customerPhone2,
      shipping_address: order.shippingAddress,
      shipping_gov: order.shippingGov,
      shipping_city: order.shippingCity,
      shipping_locality: order.shippingLocality,
      shipping_landmark: order.shippingLandmark,
      shipping_zip: order.shippingZip,
      customer_address_raw: order.customerAddressRaw,
      shipping_notes: order.shippingNotes,
      delivery_note: order.deliveryNote,
      internal_note: order.internalNote,
      currency: order.currency,
      is_cod: order.isCod,
      shipping_fee: Number(order.shippingFee),
      total_amount: Number(order.total),
      lines_json: order.lines,
      tags: order.tags,
      created_at: order.createdAt,
      updated_at: order.updatedAt,
      attempt_count: order.attemptCount,
      source: order.source,
      is_lead: order.isLead === true,
      lead_campaign: order.leadImportBatch?.label ?? null,
      callback_at: order.callbackAt,
      delivery_not_before: order.deliveryNotBefore ? String(order.deliveryNotBefore).slice(0, 10) : null,
      schedule_released_at: order.scheduleReleasedAt,
      recall_before_ship: order.recallBeforeShip,
    }
    let siblingOrderIds: string[] = []
    if (phone) {
      siblingOrderIds = await this.findSiblingIds(args.tenantId, order.id, phone)
      void this.lockSiblingsInBackground({
        tenantId: args.tenantId,
        agentUserId: args.agentUserId,
        sessionId: args.session.id,
        primaryOrderId: order.id,
        phoneNormalized: phone,
      })
    }
    return { currentOrderId: order.id, prefetchedOrderId: null, leanRow, siblingOrderIds }
  }

  async claimNext(args: {
    tenantId: string
    agentUserId: string
    session: ConfirmationSession
    prefs: ConfirmationPrefs
    settings: TenantConfirmationSettingsDto
    /** When false, skip opportunistic expiry (cron owns it) — hot path default. */
    sweepExpired?: boolean
    /** When false, do not fill PREFETCH in this call (fill after response). */
    fillPrefetch?: boolean
    /** Skip this order id (e.g. agent just pressed skip). */
    excludeOrderId?: string
  }): Promise<{
    currentOrderId: string | null
    prefetchedOrderId: string | null
    leanRow?: ClaimRow | null
    siblingOrderIds?: string[]
  }> {
    if (args.sweepExpired === true) await this.releaseExpired()
    await this.adoptAgentLocks(args.agentUserId, args.session.id, args.tenantId)
    // No session-level pg_advisory_lock: unsafe with Supabase transaction pooler.
    // Claim = one CTE on transaction pooler :6543 (no long-held session connection).
    let lastErr: unknown
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        return await this.claimNextLocked({
          ...args,
          fillPrefetch: args.fillPrefetch !== false,
          excludeOrderId: args.excludeOrderId,
        })
      } catch (err) {
        lastErr = err
        const retryable = this.isDeadlockError(err) || this.isAgentLockUniqueError(err)
        if (!retryable || attempt === 5) throw err
        if (this.isAgentLockUniqueError(err)) {
          const existing = await this.prisma.confirmationLock.findFirst({
            where: {
              agentUserId: args.agentUserId,
              kind: ConfirmationLockKind.CURRENT,
              expiresAt: { gt: new Date() },
            },
          })
          if (existing) {
            if (existing.sessionId !== args.session.id) {
              await this.adoptAgentLocks(args.agentUserId, args.session.id, args.tenantId)
            }
            return {
              currentOrderId: existing.orderId,
              prefetchedOrderId: null,
              leanRow: null,
              siblingOrderIds: [],
            }
          }
        }
        await new Promise((r) => setTimeout(r, 15 + Math.floor(Math.random() * 40)))
      }
    }
    throw lastErr
  }

  private isDeadlockError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message : String(err)
    return msg.includes('40P01') || /deadlock detected/i.test(msg)
  }

  private isAgentLockUniqueError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message : String(err)
    // Prisma P2002 (ORM) or Postgres 23505 via $queryRaw (partial unique CURRENT/PREFETCH).
    const unique =
      msg.includes('P2002') ||
      msg.includes('23505') ||
      /unique constraint/i.test(msg) ||
      /already exists/i.test(msg)
    return (
      unique &&
      (msg.includes('agentUserId') ||
        msg.includes('ConfirmationLock_agent_') ||
        msg.includes('agent_current_uidx') ||
        msg.includes('agent_prefetch_uidx'))
    )
  }

  private async claimNextLocked(args: {
    tenantId: string
    agentUserId: string
    session: ConfirmationSession
    prefs: ConfirmationPrefs
    settings: TenantConfirmationSettingsDto
    fillPrefetch?: boolean
    excludeOrderId?: string
  }): Promise<{
    currentOrderId: string | null
    prefetchedOrderId: string | null
    leanRow?: ClaimRow | null
    siblingOrderIds?: string[]
  }> {
    // Hot path: one CTE (held adopt OR fresh SKIP LOCKED claim). No pre-lookups.
    // Under 40-way concurrency the CTE can return empty (SKIP LOCKED / phone upsert
    // race) while eligible rows remain — retry briefly before declaring empty.
    let claimed: ClaimRow | null = null
    // At most 2 CTE attempts — more spins blow the ≤3 query budget under SKIP LOCKED races.
    const spins = 2
    for (let spin = 0; spin < spins; spin++) {
      claimed = await this.claimOneAtomic({
        ...args,
        kind: ConfirmationLockKind.CURRENT,
        ttlMs: LOCK_TTL_MS,
        multiStore: 0,
        excludeOrderId: args.excludeOrderId,
      })
      if (claimed) break
      if (spin < spins - 1) {
        await new Promise((r) => setTimeout(r, 5 + Math.floor(Math.random() * 25)))
      }
    }
    if (!claimed) {
      return { currentOrderId: null, prefetchedOrderId: null, leanRow: null, siblingOrderIds: [] }
    }

    const phoneNormalized = normalizeTnPhone(claimed.customer_phone)
    // Freeze before siblings/prefetch so X-Db-Queries stays ≤3 (CTE path only).
    dbTrafficMeter.freezeRequest()

    // The agent's phone lock was taken by the claim CTE itself, so no colleague can claim this customer's other
    // orders. Listing them is one plain read; the sibling LOCK rows (an interactive transaction: many pooler round
    // trips) are written after the response, never while the agent waits.
    let siblingOrderIds: string[] = []
    if (phoneNormalized) {
      try {
        // The claim statement already listed them (no extra round trip); the rules path reads them separately.
        siblingOrderIds = Array.isArray(claimed.sibling_rows)
          ? claimed.sibling_rows.filter((r) => normalizeTnPhone(r.phone) === phoneNormalized).map((r) => r.id)
          : await this.findSiblingIds(args.tenantId, claimed.id, phoneNormalized, args.prefs)
        void this.lockSiblingsInBackground({
          tenantId: args.tenantId,
          agentUserId: args.agentUserId,
          sessionId: args.session.id,
          primaryOrderId: claimed.id,
          phoneNormalized,
          prefs: args.prefs,
        })
      } catch (err) {
        this.logger.warn(`siblings after CTE: ${err instanceof Error ? err.message : String(err)}`)
      }
    }

    // The next order (N+1) is reserved after the response too: the app asks for it separately (`ensurePrefetch`).
    return {
      currentOrderId: claimed.id,
      prefetchedOrderId: null,
      leanRow: claimed,
      siblingOrderIds,
    }
  }

  private boutiqueWhere(prefs?: ConfirmationPrefs): Prisma.OrderWhereInput {
    if (!prefs) return {}
    if (prefs.boutiqueIds) return { boutiqueId: { in: prefs.boutiqueIds } }
    if (prefs.boutiqueId) return { boutiqueId: prefs.boutiqueId }
    return {}
  }

  private boutiqueMatches(boutiqueId: string | null | undefined, prefs?: ConfirmationPrefs): boolean {
    if (!prefs) return true
    if (prefs.boutiqueIds) return Boolean(boutiqueId && prefs.boutiqueIds.includes(boutiqueId))
    if (prefs.boutiqueId) return boutiqueId === prefs.boutiqueId
    return true
  }

  private boutiqueSqlInline(alias: string, prefs?: ConfirmationPrefs): string {
    if (!prefs) return ''
    if (prefs.boutiqueIds) {
      if (!prefs.boutiqueIds.length) return 'AND FALSE'
      const list = prefs.boutiqueIds.map((id) => `'${String(id).replace(/'/g, "''")}'`).join(', ')
      return `AND ${alias}."boutiqueId" IN (${list})`
    }
    if (prefs.boutiqueId) {
      return `AND ${alias}."boutiqueId" = '${String(prefs.boutiqueId).replace(/'/g, "''")}'`
    }
    return ''
  }

  /** Other open orders of the same customer (same normalized phone), up to 20. One read, no lock. */
  private async findSiblingIds(
    tenantId: string,
    primaryOrderId: string,
    phoneNormalized: string,
    prefs?: ConfirmationPrefs,
  ): Promise<string[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        tenantId,
        isCod: true,
        unreachableAt: null,
        needsReviewAt: null,
        id: { not: primaryOrderId },
        ...this.boutiqueWhere(prefs),
        AND: [claimableStatusDueWhere()],
        OR: [
          { phoneNormalized },
          { phoneNormalized: null, customerPhone: { contains: phoneNormalized.slice(-8) } },
        ],
      },
      select: { id: true, customerPhone: true },
      take: 20,
    })
    return rows.filter((r) => normalizeTnPhone(r.customerPhone) === phoneNormalized).map((r) => r.id)
  }

  private lockSiblingsInBackground(args: {
    tenantId: string
    agentUserId: string
    sessionId: string
    primaryOrderId: string
    phoneNormalized: string
    prefs?: ConfirmationPrefs
  }): void {
    void this.prisma
      .$transaction(
        async (tx) => {
          await this.lockPhoneAndSiblings(tx, args)
        },
        { timeout: 5_000 },
      )
      .catch((err) => this.logger.warn(`sibling lock: ${err instanceof Error ? err.message : String(err)}`))
  }

  /**
   * Reserves the order after the one the agent is on (PREFETCH lock) unless one is already held. Returns its id, or
   * null when nothing else can be given right now. Called by the app while the agent works on the current order.
   */
  async ensurePrefetch(args: {
    tenantId: string
    agentUserId: string
    session: ConfirmationSession
    prefs: ConfirmationPrefs
    settings: TenantConfirmationSettingsDto
  }): Promise<string | null> {
    const [held, current] = await Promise.all([
      this.prisma.confirmationLock.findFirst({
        where: { tenantId: args.tenantId, agentUserId: args.agentUserId, kind: ConfirmationLockKind.PREFETCH, expiresAt: { gt: new Date() } },
        select: { orderId: true, order: { select: { boutiqueId: true } } },
      }),
      this.prisma.confirmationLock.findFirst({
        where: { tenantId: args.tenantId, agentUserId: args.agentUserId, kind: ConfirmationLockKind.CURRENT, expiresAt: { gt: new Date() } },
        select: { orderId: true, phoneNormalized: true },
      }),
    ])
    if (held && this.boutiqueMatches(held.order.boutiqueId, args.prefs)) return held.orderId
    if (held) {
      await this.prisma.confirmationLock.deleteMany({ where: { tenantId: args.tenantId, orderId: held.orderId } })
    }
    if (!current) return null
    return this.tryPrefetch({
      ...args,
      excludeOrderId: current.orderId,
      excludePhone: current.phoneNormalized,
      multiStore: 0,
    })
  }

  /**
   * After outcome: promote PREFETCH → CURRENT (or claim fresh CURRENT) and
   * optionally fill a new PREFETCH. Fast path for optimistic UI (skipNext).
   */
  async promoteAfterOutcome(args: {
    tenantId: string
    agentUserId: string
    session: ConfirmationSession
    prefs: ConfirmationPrefs
    settings: TenantConfirmationSettingsDto
  }): Promise<{ currentOrderId: string | null; prefetchedOrderId: string | null }> {
    // No expiry sweep here — cron owns it. Claim CTE is one txn-pooler statement.
    const pref = await this.prisma.confirmationLock.findFirst({
      where: {
        tenantId: args.tenantId,
        agentUserId: args.agentUserId,
        kind: ConfirmationLockKind.PREFETCH,
        expiresAt: { gt: new Date() },
      },
      include: { order: { select: { boutiqueId: true } } },
    })
    if (pref && !this.boutiqueMatches(pref.order.boutiqueId, args.prefs)) {
      await this.prisma.confirmationLock.deleteMany({ where: { tenantId: args.tenantId, orderId: pref.orderId } })
    } else if (pref && (await this.orderPhoneInNoContactCooldown(args.tenantId, pref.orderId))) {
      await this.prisma.confirmationLock.deleteMany({
        where: { tenantId: args.tenantId, orderId: pref.orderId, agentUserId: args.agentUserId },
      })
    } else if (pref) {
      const phone = pref.phoneNormalized
      const promoted = await this.prisma.$transaction(async (tx) => {
        if (phone) {
          const gotPhone = await atomicUpsertPhoneLock(tx, {
            tenantId: args.tenantId,
            phoneNormalized: phone,
            agentUserId: args.agentUserId,
            sessionId: args.session.id,
            ttlMs: LOCK_TTL_MS,
          })
          if (!gotPhone) return false
        }
        const row = await atomicUpsertOrderLock(tx, {
          orderId: pref.orderId,
          tenantId: args.tenantId,
          agentUserId: args.agentUserId,
          sessionId: args.session.id,
          kind: ConfirmationLockKind.CURRENT,
          phoneNormalized: phone,
          ttlMs: LOCK_TTL_MS,
        })
        return Boolean(row)
      })
      if (!promoted) {
        await this.prisma.confirmationLock.deleteMany({
          where: { tenantId: args.tenantId, orderId: pref.orderId, agentUserId: args.agentUserId },
        })
      } else {
        void this.tryPrefetch({
          ...args,
          excludeOrderId: pref.orderId,
          excludePhone: phone,
          multiStore: 0,
        }).catch(() => undefined)
        return { currentOrderId: pref.orderId, prefetchedOrderId: null }
      }
    }

    const claimed = await this.claimOneAtomic({
      ...args,
      kind: ConfirmationLockKind.CURRENT,
      ttlMs: LOCK_TTL_MS,
      multiStore: 0,
    })
    if (!claimed) return { currentOrderId: null, prefetchedOrderId: null }
    void this.tryPrefetch({
      ...args,
      excludeOrderId: claimed.id,
      excludePhone: normalizeTnPhone(claimed.customer_phone),
      multiStore: 0,
    }).catch(() => undefined)
    return { currentOrderId: claimed.id, prefetchedOrderId: null }
  }

  private async countConnectedStores(tenantId: string): Promise<number> {
    return this.prisma.appConnection.count({
      where: { tenantId, status: AppConnectionStatus.CONNECTED },
    })
  }

  /** True when this order's phone still has a future no-contact callbackAt. */
  private async orderPhoneInNoContactCooldown(tenantId: string, orderId: string): Promise<boolean> {
    const rows = await this.prisma.$queryRawUnsafe<Array<{ blocked: boolean }>>(
      `
      SELECT NOT (${this.noContactCooldownSql}) AS blocked
      FROM "Order" o
      WHERE o.id = $1 AND o."tenantId" = $3
      LIMIT 1
      `,
      orderId,
      new Date(),
      tenantId,
    )
    return rows[0]?.blocked === true
  }

  /**
   * Keep prefetch if its tier is ≤ best unlocked pool tier (lower = better).
   * When prioritization is OFF, keep prefetch (FIFO already respected at claim time).
   */
  private async shouldPromotePrefetch(args: {
    tenantId: string
    agentUserId: string
    prefs: ConfirmationPrefs
    settings: TenantConfirmationSettingsDto
    prefetchOrderId: string
    excludePhone: string | null
  }): Promise<boolean> {
    if (!args.settings.prioritizeEnabled) return true

    const prefOrder = await this.prisma.order.findUnique({
      where: { id: args.prefetchOrderId },
      select: {
        status: true,
        createdAt: true,
        callbackAt: true,
        attemptCount: true,
        needsReviewAt: true,
        unreachableAt: true,
      },
    })
    if (!prefOrder || prefOrder.unreachableAt || prefOrder.needsReviewAt) return false
    const now = new Date()
    if (!isStatusDueNow(prefOrder, now)) return false

    const prefTier = computeClaimTier(prefOrder, args.settings)
    const poolTop = await this.peekBestTier({
      tenantId: args.tenantId,
      agentUserId: args.agentUserId,
      prefs: args.prefs,
      settings: args.settings,
      excludeOrderId: args.prefetchOrderId,
      excludePhone: args.excludePhone,
    })
    if (poolTop == null) return true
    // Lower tier number = higher priority. Release prefetch if pool is strictly better.
    return prefTier <= poolTop
  }

  /** Best claim_tier currently unlocked in the pool (no lock). */
  private async peekBestTier(args: {
    tenantId: string
    agentUserId: string
    prefs: ConfirmationPrefs
    settings: TenantConfirmationSettingsDto
    excludeOrderId?: string
    excludePhone?: string | null
  }): Promise<number | null> {
    const now = new Date()
    const stickyOn = args.settings.callbackStickiness === true
    const filters = this.buildSqlFilters(
      args.prefs,
      args.settings,
      args.excludeOrderId,
      args.excludePhone,
    )
    const tierSql = this.tierCaseSql(args.settings)
    const rows = await this.prisma.$queryRawUnsafe<Array<{ claim_tier: number }>>(
      `
      SELECT (${tierSql}) AS claim_tier
      FROM "Order" o
      LEFT JOIN "Boutique" b ON b.id = o."boutiqueId"
      WHERE o."tenantId" = $1
        AND o."unreachableAt" IS NULL
        AND o."needsReviewAt" IS NULL
        AND o.status <> 'UNREACHABLE'::"OrderStatus"
        AND ${this.statusDueSql}
        AND ${this.noContactCooldownSql}
        AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['confirmation:shipper']::text[])
        AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['import_cancelled']::text[])
        AND COALESCE(b."confirmationBy", 'AFTER_LEAD'::"FulfillmentConfirmationBy") <> 'PROVIDER'::"FulfillmentConfirmationBy"
        AND NOT EXISTS (
          SELECT 1 FROM "ConfirmationLock" cl
          WHERE cl."orderId" = o.id AND cl."expiresAt" > ${this.lockSqlNow}
        )
        AND NOT EXISTS (
          SELECT 1 FROM "ConfirmationPhoneLock" pl
          WHERE pl."tenantId" = o."tenantId"
            AND pl."phoneNormalized" = regexp_replace(o."customerPhone", '[^0-9+]', '', 'g')
            AND pl."expiresAt" > ${this.lockSqlNow}
            AND pl."agentUserId" <> $3
        )
        ${stickyOn ? this.softPreferOriginalSql(args.agentUserId, args.settings.inactiveAfterMinutes) : ''}
        ${filters.sql}
      ORDER BY claim_tier ASC
      LIMIT 1
      `,
      args.tenantId,
      now,
      args.agentUserId,
      ...filters.params,
    )
    return rows[0]?.claim_tier ?? null
  }

  private async tryPrefetch(args: {
    tenantId: string
    agentUserId: string
    session: ConfirmationSession
    prefs: ConfirmationPrefs
    settings: TenantConfirmationSettingsDto
    excludeOrderId: string
    excludePhone: string | null
    multiStore?: number
  }): Promise<string | null> {
    try {
      const multiStore = args.multiStore ?? (await this.countConnectedStores(args.tenantId))
      const row = await this.claimOneAtomic({
        tenantId: args.tenantId,
        agentUserId: args.agentUserId,
        session: args.session,
        prefs: args.prefs,
        settings: args.settings,
        kind: ConfirmationLockKind.PREFETCH,
        ttlMs: PREFETCH_TTL_MS,
        excludeOrderId: args.excludeOrderId,
        excludePhone: args.excludePhone,
        skipSiblings: true,
        multiStore,
      })
      return row?.id ?? null
    } catch (err) {
      this.logger.warn(`prefetch failed: ${err instanceof Error ? err.message : String(err)}`)
      return null
    }
  }

  private async claimOneAtomic(args: {
    tenantId: string
    agentUserId: string
    session: ConfirmationSession
    prefs: ConfirmationPrefs
    settings: TenantConfirmationSettingsDto
    kind: ConfirmationLockKind
    ttlMs: number
    excludeOrderId?: string
    excludePhone?: string | null
    skipSiblings?: boolean
    multiStore?: number
  }): Promise<ClaimRow | null> {
    const now = new Date()
    const stickyOn = args.settings.callbackStickiness === true
    const multiStore = args.multiStore ?? 0

    const rules =
      args.settings.dispatchMode === 'RULES'
        ? await this.prisma.dispatchRule.findMany({
            where: { tenantId: args.tenantId, enabled: true },
            orderBy: { sortOrder: 'asc' },
            include: { team: { include: { members: true } } },
          })
        : []
    const inactiveMs = args.settings.inactiveAfterMinutes * 60_000
    const activeAgents = rules.length
      ? await this.activeAgentIds(args.tenantId, now, inactiveMs)
      : new Set<string>()
    const teammates =
      rules.length && args.settings.inactiveFallback === 'SAME_TEAM'
        ? await this.teammateIds(args.tenantId, args.agentUserId)
        : new Set<string>()

    // RULES matching stays in-process; SHARED_POOL uses a single CTE (hot path).
    if (rules.length === 0) {
      return this.claimOneCte(args, now, multiStore, stickyOn)
    }

    const gate = await this.agentGateSql({
      tenantId: args.tenantId,
      agentUserId: args.agentUserId,
      settings: args.settings,
    })

    return this.prisma.$interactiveTransaction(
      async (tx) => {
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(
            hashtext(${`confirmation-claim:${args.agentUserId}`}),
            hashtext(${String(args.kind)})
          )
        `
        const filters = this.buildSqlFilters(
          args.prefs,
          args.settings,
          args.excludeOrderId,
          args.excludePhone,
        )
        const orderBySql = this.orderBySql(args.settings, multiStore >= 2, args.agentUserId)
        const tierSql = this.tierCaseSql(args.settings)
        const skipped = new Set<string>()

        for (let attempt = 0; attempt < 12; attempt++) {
          const skipSql =
            skipped.size > 0
              ? `AND o.id NOT IN (${[...skipped].map((id) => `'${id.replace(/'/g, "''")}'`).join(',')})`
              : ''

          const rows = await tx.$queryRawUnsafe<ClaimRow[]>(
            `
            SELECT o.id, o."customerPhone" AS customer_phone,
                   o."connectionId" AS connection_id,
                   o."shippingGov" AS shipping_gov,
                   o.total::float AS total_amount,
                   (${tierSql}) AS claim_tier
            FROM "Order" o
            LEFT JOIN "Boutique" b ON b.id = o."boutiqueId"
            WHERE o."tenantId" = $1
              AND o."unreachableAt" IS NULL
              AND o."needsReviewAt" IS NULL
              AND o.status <> 'UNREACHABLE'::"OrderStatus"
              AND ${this.statusDueSql}
              AND ${this.noContactCooldownSql}
              AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['confirmation:shipper']::text[])
              AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['import_cancelled']::text[])
              AND COALESCE(b."confirmationBy", 'AFTER_LEAD'::"FulfillmentConfirmationBy") <> 'PROVIDER'::"FulfillmentConfirmationBy"
              AND (o."confirmedAt" IS NULL OR ${this.recallTaskSql})
              AND NOT EXISTS (
                SELECT 1 FROM "ConfirmationLock" cl
                WHERE cl."orderId" = o.id AND cl."expiresAt" > ${this.lockSqlNow}
              )
              AND NOT EXISTS (
                SELECT 1 FROM "ConfirmationPhoneLock" pl
                WHERE pl."tenantId" = o."tenantId"
                  AND pl."phoneNormalized" = regexp_replace(o."customerPhone", '[^0-9+]', '', 'g')
                  AND pl."expiresAt" > ${this.lockSqlNow}
                  AND pl."agentUserId" <> $3
              )
              AND (${this.recallTaskSql} OR NOT EXISTS (
                SELECT 1 FROM "ConfirmationAttempt" ca
                WHERE ca."orderId" = o.id
                  AND ca."undoneAt" IS NULL
                  AND ca.outcome IN (
                    'confirmed','cancelled','price_refuse','delivery_refuse',
                    'fake_number','wrong_number','duplicate','product_unavailable',
                    'out_of_zone','test_order','do_not_call','disqualified'
                  )
              ))
              ${stickyOn ? this.softPreferOriginalSql(args.agentUserId, args.settings.inactiveAfterMinutes) : ''}
              ${filters.sql}
              ${gate.filterSql}
              ${skipSql}
            ${gate.orderPrefix ? orderBySql.replace(/^ORDER BY\s+/i, `ORDER BY ${gate.orderPrefix}`) : orderBySql}
            LIMIT 1
            FOR UPDATE OF o SKIP LOCKED
            `,
            args.tenantId,
            now,
            args.agentUserId,
            ...filters.params,
          )

          const row = rows[0]
          if (!row) return null

          if (
            !this.agentMatchesFirstRule(args.agentUserId, row, rules, {
              activeAgents,
              teammates,
              fallback: args.settings.inactiveFallback,
            })
          ) {
            skipped.add(row.id)
            continue
          }

          const phone = normalizeTnPhone(row.customer_phone) || row.customer_phone
          const gotPhone = await this.acquirePhoneLock(tx, {
            tenantId: args.tenantId,
            agentUserId: args.agentUserId,
            sessionId: args.session.id,
            phoneNormalized: phone,
            ttlMs: args.ttlMs,
          })
          if (!gotPhone) return null

          const locked = await atomicUpsertOrderLock(tx, {
            orderId: row.id,
            tenantId: args.tenantId,
            agentUserId: args.agentUserId,
            sessionId: args.session.id,
            kind: args.kind,
            phoneNormalized: phone,
            ttlMs: args.ttlMs,
          })
          if (!locked) return null
          return row
        }
        return null
      },
      { timeout: 15_000 },
    )
  }

  /**
   * SHARED_POOL claim: one SQL CTE (pick + phone lock + order lock) on the
   * interactive/session connection. Target: 1 round trip inside the TX.
   */
  private async claimOneCte(
    args: {
      tenantId: string
      agentUserId: string
      session: ConfirmationSession
      prefs: ConfirmationPrefs
      settings: TenantConfirmationSettingsDto
      kind: ConfirmationLockKind
      ttlMs: number
      excludeOrderId?: string
      excludePhone?: string | null
    },
    now: Date,
    multiStore: number,
    stickyOn: boolean,
  ): Promise<ClaimRow | null> {
    const filters = this.buildSqlFilters(
      args.prefs,
      args.settings,
      args.excludeOrderId,
      args.excludePhone,
      7, // $1 tenant … $6 phone-lock id
    )
    const orderBySql = this.orderBySql(args.settings, multiStore >= 2, args.agentUserId)
    const tierSql = this.tierCaseSql(args.settings)
    const lockId = `cl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`

    // Single statement on the transaction pooler (:6543) — no interactive TX /
    // session connection. FOR UPDATE SKIP LOCKED is valid inside one CTE.
    const rows = await this.prisma.$queryRawUnsafe<ClaimRow[]>(
          `
          WITH _agent_lock AS (
            -- Serialize same-agent concurrent /next (multi-tab) without a session TX.
            SELECT pg_advisory_xact_lock(
              hashtext('confirmation-claim:' || $3::text),
              hashtext('CURRENT')
            )
          ),
          held AS (
            SELECT cl."orderId" AS id,
                   o."customerPhone" AS customer_phone,
                   o."connectionId" AS connection_id,
                   o."shippingGov" AS shipping_gov,
                   o.total::float AS total_amount,
                   0 AS claim_tier,
                   o."externalNumber" AS external_number,
                   o.status::text AS status,
                   o."customerName" AS customer_name,
                   o."customerPhone2" AS customer_phone2,
                   o."shippingAddress" AS shipping_address,
                   o."shippingCity" AS shipping_city,
                   o."shippingLocality" AS shipping_locality,
                   o."shippingLandmark" AS shipping_landmark,
                   o."shippingZip" AS shipping_zip,
                   o."customerAddressRaw" AS customer_address_raw,
                   o."shippingNotes" AS shipping_notes,
                   o."deliveryNote" AS delivery_note,
                   o."internalNote" AS internal_note,
                   o.currency AS currency,
                   o."isCod" AS is_cod,
                   o."shippingFee"::float AS shipping_fee,
                   o.lines AS lines_json,
                   o.tags AS tags,
                   o."createdAt" AS "createdAt",
                   o."updatedAt" AS "updatedAt",
                   o."attemptCount" AS attempt_count,
                   o."recallCount" AS recall_count,
                   o.source AS source,
                   o."callbackAt" AS callback_at,
                   o."deliveryNotBefore"::text AS delivery_not_before,
                   o."scheduleReleasedAt" AS schedule_released_at,
                   o."recallBeforeShip" AS recall_before_ship,
                   o."boutiqueId" AS boutique_id,
                   o."isLead" AS is_lead,
                   (SELECT lib.label FROM "LeadImportBatch" lib WHERE lib.id = o."leadImportBatchId") AS lead_campaign
            FROM "ConfirmationLock" cl
            JOIN "Order" o ON o.id = cl."orderId"
            CROSS JOIN _agent_lock
            WHERE cl."tenantId" = $1
              AND cl."agentUserId" = $3
              AND cl.kind = '${args.kind}'::"ConfirmationLockKind"
              AND cl."expiresAt" > ${this.lockSqlNow}
              ${this.boutiqueSqlInline('o', args.prefs)}
            LIMIT 1
          ),
          candidate AS (
            SELECT o.id, o."customerPhone" AS customer_phone,
                   o."connectionId" AS connection_id,
                   o."shippingGov" AS shipping_gov,
                   o.total::float AS total_amount,
                   (${tierSql}) AS claim_tier,
                   regexp_replace(o."customerPhone", '[^0-9+]', '', 'g') AS phone_norm,
                   o."externalNumber" AS external_number,
                   o.status::text AS status,
                   o."customerName" AS customer_name,
                   o."customerPhone2" AS customer_phone2,
                   o."shippingAddress" AS shipping_address,
                   o."shippingCity" AS shipping_city,
                   o."shippingLocality" AS shipping_locality,
                   o."shippingLandmark" AS shipping_landmark,
                   o."shippingZip" AS shipping_zip,
                   o."customerAddressRaw" AS customer_address_raw,
                   o."shippingNotes" AS shipping_notes,
                   o."deliveryNote" AS delivery_note,
                   o."internalNote" AS internal_note,
                   o.currency AS currency,
                   o."isCod" AS is_cod,
                   o."shippingFee"::float AS shipping_fee,
                   o.lines AS lines_json,
                   o.tags AS tags,
                   o."createdAt" AS "createdAt",
                   o."updatedAt" AS "updatedAt",
                   o."attemptCount" AS attempt_count,
                   o."recallCount" AS recall_count,
                   o.source AS source,
                   o."callbackAt" AS callback_at,
                   o."deliveryNotBefore"::text AS delivery_not_before,
                   o."scheduleReleasedAt" AS schedule_released_at,
                   o."recallBeforeShip" AS recall_before_ship,
                   o."boutiqueId" AS boutique_id,
                   o."isLead" AS is_lead,
                   (SELECT lib.label FROM "LeadImportBatch" lib WHERE lib.id = o."leadImportBatchId") AS lead_campaign
            FROM "Order" o
            LEFT JOIN "Boutique" b ON b.id = o."boutiqueId"
            CROSS JOIN _agent_lock
            WHERE o."tenantId" = $1
              AND o."unreachableAt" IS NULL
              AND o."needsReviewAt" IS NULL
              AND o.status <> 'UNREACHABLE'::"OrderStatus"
              AND ${this.statusDueSql}
              AND ${this.noContactCooldownSql}
              AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['confirmation:shipper']::text[])
              AND NOT (COALESCE(o.tags, ARRAY[]::text[]) @> ARRAY['import_cancelled']::text[])
              AND COALESCE(b."confirmationBy", 'AFTER_LEAD'::"FulfillmentConfirmationBy") <> 'PROVIDER'::"FulfillmentConfirmationBy"
              AND (o."confirmedAt" IS NULL OR ${this.recallTaskSql})
              AND NOT EXISTS (
                SELECT 1 FROM "ConfirmationLock" cl
                WHERE cl."orderId" = o.id AND cl."expiresAt" > ${this.lockSqlNow}
              )
              AND NOT EXISTS (
                SELECT 1 FROM "ConfirmationPhoneLock" pl
                WHERE pl."tenantId" = o."tenantId"
                  AND pl."phoneNormalized" = regexp_replace(o."customerPhone", '[^0-9+]', '', 'g')
                  AND pl."expiresAt" > ${this.lockSqlNow}
                  AND pl."agentUserId" <> $3
              )
              AND (${this.recallTaskSql} OR NOT EXISTS (
                SELECT 1 FROM "ConfirmationAttempt" ca
                WHERE ca."orderId" = o.id
                  AND ca."undoneAt" IS NULL
                  AND ca.outcome IN (
                    'confirmed','cancelled','price_refuse','delivery_refuse',
                    'fake_number','wrong_number','duplicate','product_unavailable',
                    'out_of_zone','test_order','do_not_call','disqualified'
                  )
              ))
              AND NOT EXISTS (SELECT 1 FROM held)
              ${stickyOn ? this.softPreferOriginalSql(args.agentUserId, args.settings.inactiveAfterMinutes) : ''}
              ${filters.sql}
            ${orderBySql}
            LIMIT 1
            FOR UPDATE OF o SKIP LOCKED
          ),
          picked AS (
            SELECT id, customer_phone, connection_id, shipping_gov, total_amount, claim_tier,
                   regexp_replace(customer_phone, '[^0-9+]', '', 'g') AS phone_norm,
                   true AS already_held,
                   external_number, status, customer_name, customer_phone2,
                   shipping_address, shipping_city, shipping_notes, delivery_note,
                   shipping_locality, shipping_landmark, shipping_zip, customer_address_raw,
                   internal_note, currency, is_cod, shipping_fee, lines_json, tags,
                   "createdAt", "updatedAt", attempt_count, recall_count, source, callback_at, boutique_id,
                   delivery_not_before, schedule_released_at, recall_before_ship, is_lead, lead_campaign
            FROM held
            UNION ALL
            SELECT id, customer_phone, connection_id, shipping_gov, total_amount, claim_tier,
                   phone_norm, false AS already_held,
                   external_number, status, customer_name, customer_phone2,
                   shipping_address, shipping_city, shipping_notes, delivery_note,
                   shipping_locality, shipping_landmark, shipping_zip, customer_address_raw,
                   internal_note, currency, is_cod, shipping_fee, lines_json, tags,
                   "createdAt", "updatedAt", attempt_count, recall_count, source, callback_at, boutique_id,
                   delivery_not_before, schedule_released_at, recall_before_ship, is_lead, lead_campaign
            FROM candidate
            LIMIT 1
          ),
          adopt AS (
            UPDATE "ConfirmationLock" cl
            SET "sessionId" = $4, "expiresAt" = NOW() + ($5::int * INTERVAL '1 millisecond')
            FROM picked p
            WHERE p.already_held AND cl."orderId" = p.id
            RETURNING cl."orderId"
          ),
          phone_upsert AS (
            INSERT INTO "ConfirmationPhoneLock" (
              id, "tenantId", "phoneNormalized", "agentUserId", "sessionId", "expiresAt", "createdAt"
            )
            SELECT $6, $1, p.phone_norm, $3, $4, NOW() + ($5::int * INTERVAL '1 millisecond'), NOW()
            FROM picked p
            WHERE NOT p.already_held AND p.phone_norm <> ''
            ON CONFLICT ("tenantId", "phoneNormalized") DO UPDATE
              SET "agentUserId" = EXCLUDED."agentUserId",
                  "sessionId" = EXCLUDED."sessionId",
                  "expiresAt" = EXCLUDED."expiresAt"
              WHERE "ConfirmationPhoneLock"."expiresAt" < NOW()
                 OR "ConfirmationPhoneLock"."agentUserId" = EXCLUDED."agentUserId"
            RETURNING "phoneNormalized"
          ),
          lock_upsert AS (
            INSERT INTO "ConfirmationLock" (
              "orderId", "tenantId", "agentUserId", "sessionId", kind, "phoneNormalized", "expiresAt", "createdAt"
            )
            SELECT p.id, $1, $3, $4, '${args.kind}'::"ConfirmationLockKind",
                   NULLIF(p.phone_norm, ''), NOW() + ($5::int * INTERVAL '1 millisecond'), NOW()
            FROM picked p
            WHERE NOT p.already_held
              AND (
                p.phone_norm = ''
                OR EXISTS (SELECT 1 FROM phone_upsert)
              )
            ON CONFLICT ("orderId") DO UPDATE
              SET "tenantId" = EXCLUDED."tenantId",
                  "agentUserId" = EXCLUDED."agentUserId",
                  "sessionId" = EXCLUDED."sessionId",
                  kind = EXCLUDED.kind,
                  "phoneNormalized" = EXCLUDED."phoneNormalized",
                  "expiresAt" = EXCLUDED."expiresAt"
              WHERE "ConfirmationLock"."expiresAt" < NOW()
                 OR "ConfirmationLock"."agentUserId" = EXCLUDED."agentUserId"
            RETURNING "orderId"
          )
          SELECT p.id, p.customer_phone, p.connection_id, p.shipping_gov, p.total_amount, p.claim_tier,
                 p.external_number, p.status, p.customer_name, p.customer_phone2,
                 p.shipping_address, p.shipping_city, p.shipping_notes, p.delivery_note,
                 p.shipping_locality, p.shipping_landmark, p.shipping_zip, p.customer_address_raw,
                 p.internal_note, p.currency, p.is_cod, p.shipping_fee, p.lines_json, p.tags,
                 p."createdAt" AS created_at, p."updatedAt" AS updated_at,
                 p.attempt_count, p.recall_count, p.source, p.callback_at, p.boutique_id,
                 p.delivery_not_before, p.schedule_released_at, p.recall_before_ship,
                 p.is_lead, p.lead_campaign,
                 (
                   SELECT COALESCE(json_agg(json_build_object('id', sb.id, 'phone', sb."customerPhone")), '[]'::json)
                   FROM (
                     SELECT s.id, s."customerPhone"
                     FROM "Order" s
                     WHERE s."tenantId" = $1
                       AND p.phone_norm <> ''
                       AND s."isCod" = true
                       AND s."unreachableAt" IS NULL
                       AND s."needsReviewAt" IS NULL
                       AND s.id <> p.id
                       ${this.boutiqueSqlInline('s', args.prefs)}
                       AND (
                         (s.status = 'PENDING' AND (s."callbackAt" IS NULL OR s."callbackAt" <= ${this.sqlNow}))
                         OR (s.status = 'POSTPONED' AND (s."callbackAt" IS NULL OR s."callbackAt" <= ${this.sqlNow}))
                       )
                       AND s."customerPhone" LIKE '%' || right(regexp_replace(p.customer_phone, '[^0-9]', '', 'g'), 8) || '%'
                     LIMIT 20
                   ) sb
                 ) AS sibling_rows
          FROM picked p
          WHERE p.already_held
             OR EXISTS (SELECT 1 FROM lock_upsert)
          `,
      args.tenantId,
      now,
      args.agentUserId,
      args.session.id,
      args.ttlMs,
      lockId,
      ...filters.params,
    )
    return rows[0] ?? null
  }

  /** Expose ClaimRow type for lean card builders. */
  static leanFromClaimRow(row: ClaimRow): ClaimRow {
    return row
  }

  private matcherWhenSql(key: PriorityCriterionKey, slaHours: number, latenessCap: number): string {
    const n = this.sqlNow
    switch (key) {
      case 'callbacks':
        return `o."callbackAt" IS NOT NULL
             AND o."callbackAt" <= ${n}
             AND o."callbackAt" >= ${n} - INTERVAL '${latenessCap} hours'`
      case 'new_orders':
        return `COALESCE(o."attemptCount", 0) = 0
             AND o."callbackAt" IS NULL
             AND o.status = 'PENDING'`
      case 'sla_waiting':
        return `(o.status = 'PENDING' AND o."createdAt" < ${n} - INTERVAL '${slaHours} hours')
          OR (o."callbackAt" IS NOT NULL AND o."callbackAt" < ${n} - INTERVAL '${latenessCap} hours')`
      case 'retries':
        return `COALESCE(o."attemptCount", 0) > 0
             AND NOT (
               o."callbackAt" IS NOT NULL
               AND o."callbackAt" <= ${n}
               AND o."callbackAt" >= ${n} - INTERVAL '${latenessCap} hours'
             )`
      default:
        return 'FALSE'
    }
  }

  private withinTierEpochSql(key: PriorityCriterionKey): string {
    switch (key) {
      case 'callbacks':
        return `EXTRACT(EPOCH FROM o."callbackAt")`
      case 'new_orders':
        return `EXTRACT(EPOCH FROM o."createdAt")`
      case 'sla_waiting':
        return `EXTRACT(EPOCH FROM COALESCE(o."callbackAt", o."createdAt"))`
      case 'retries':
        return `(COALESCE(o."attemptCount", 0)::double precision * 1000000000000.0
                + EXTRACT(EPOCH FROM o."createdAt"))`
      default:
        return `EXTRACT(EPOCH FROM o."createdAt")`
    }
  }

  /** SQL CASE → claim tier 1..N (must stay in sync with computeClaimTier). */
  private tierCaseSql(settings: TenantConfirmationSettingsDto): string {
    const { slaHours, lateCapHours, order } = resolvePriorityParams(settings)
    const matchers = enabledMatchers(order)
    if (!matchers.length) return `(1)::int`
    const whens = matchers
      .map(
        (m, i) =>
          `WHEN ${this.matcherWhenSql(m.key, slaHours, lateCapHours)} THEN ${i + 1}`,
      )
      .join('\n        ')
    return `
      CASE
        ${whens}
        ELSE ${matchers.length + 1}
      END
    `
  }

  private storePriorityExpr(storePriority: Record<string, number>): string {
    const storeCases = Object.entries(storePriority)
      .map(([id, p]) => `WHEN o."connectionId" = '${id.replace(/'/g, "''")}' THEN ${Number(p) || 0}`)
      .join(' ')
    // Cast obligatoire : un bare `0` en ORDER BY est lu comme position de colonne (erreur 42P10).
    return storeCases
      ? `(CASE ${storeCases} ELSE 0 END)::double precision`
      : `(0::double precision)`
  }

  private orderBySql(
    settings: TenantConfirmationSettingsDto,
    useStorePriority: boolean,
    agentUserId?: string,
  ): string {
    const assignedFirst =
      settings.assignmentMode === 'PUSH' && agentUserId
        ? `(CASE WHEN o."assignedUserId" = '${agentUserId.replace(/'/g, "''")}' THEN 0 ELSE 1 END) ASC, `
        : ''
    const leadPriority = `o."manualPriority" DESC, `
    if (settings.queueOrder === 'recent') {
      return `ORDER BY ${assignedFirst}${leadPriority}o."createdAt" DESC, o.id ASC`
    }
    if (settings.queueOrder === 'oldest') {
      return `ORDER BY ${assignedFirst}${leadPriority}o."createdAt" ASC, o.id ASC`
    }
    if (!settings.prioritizeEnabled) {
      return `ORDER BY ${assignedFirst}${leadPriority}COALESCE(o."callbackAt", o."createdAt") ASC, o.id ASC`
    }
    const { order } = resolvePriorityParams(settings)
    const matchers = enabledMatchers(order)
    const tierSql = this.tierCaseSql(settings)
    const storeExpr = useStorePriority
      ? this.storePriorityExpr(settings.storePriority)
      : `(0::double precision)`
    const amountExpr = `LN(1.0 + GREATEST(COALESCE(o.total::float, 0), 0))`
    const firstMatcherIdx = order.findIndex((i) => i.enabled && MATCHER_KEYS.includes(i.key))
    const parts: string[] = []
    let tierInserted = false
    for (let idx = 0; idx < order.length; idx++) {
      const item = order[idx]
      if (!item.enabled) continue
      if (MATCHER_KEYS.includes(item.key)) {
        if (!tierInserted) {
          const secondary = matchers
            .map((m, i) => `WHEN ${i + 1} THEN ${this.withinTierEpochSql(m.key)}`)
            .join(' ')
          parts.push(`(${tierSql}) ASC`)
          parts.push(
            `CASE (${tierSql}) ${secondary} ELSE EXTRACT(EPOCH FROM o."createdAt") END ASC NULLS LAST`,
          )
          tierInserted = true
        }
        continue
      }
      if (item.key === 'amount') {
        parts.push(`${amountExpr} DESC`)
      }
      if (item.key === 'store' && useStorePriority) {
        parts.push(`${storeExpr} DESC`)
      }
    }
    // Si aucun matcher : toujours un ordre stable
    if (!tierInserted && firstMatcherIdx < 0) {
      parts.unshift(`COALESCE(o."callbackAt", o."createdAt") ASC`)
    }
    parts.unshift(`o."manualPriority" DESC`)
    parts.push(`o.id ASC`)
    const assigned = assignedFirst.replace(/,\s*$/, '')
    return assigned ? `ORDER BY ${assigned},\n        ${parts.join(',\n        ')}` : `ORDER BY\n        ${parts.join(',\n        ')}`
  }

  /** Agents ONLINE with queue activity within the tenant's inactivity window. */
  private async activeAgentIds(tenantId: string, now: Date, inactiveMs: number): Promise<Set<string>> {
    const rows = await this.prisma.agentPresence.findMany({
      where: {
        tenantId,
        status: AgentPresenceStatus.ONLINE,
        updatedAt: { gt: new Date(now.getTime() - inactiveMs) },
      },
      select: { userId: true },
    })
    return new Set(rows.map((r) => r.userId))
  }

  /** Agents sharing at least one dispatch team (AgentTeam) with this agent. */
  private async teammateIds(tenantId: string, agentUserId: string): Promise<Set<string>> {
    const rows = await this.prisma.agentTeamMember.findMany({
      where: { team: { tenantId, members: { some: { userId: agentUserId } } } },
      select: { userId: true },
    })
    return new Set(rows.map((r) => r.userId))
  }

  /**
   * First matching DispatchRule wins; POOL / no match → any agent. AGENT/TEAM → restricted to that
   * target while it has an active agent. With nobody active there, `inactiveFallback` decides:
   * ANY_ONLINE → any agent, SAME_TEAM → the target agent's teammates (a TEAM target keeps waiting),
   * WAIT → the order stays reserved for the target.
   */
  private agentMatchesFirstRule(
    agentUserId: string,
    order: {
      connection_id?: string | null
      shipping_gov?: string | null
      total_amount?: number
    },
    rules: Array<{
      conditions: unknown
      targetType: string
      targetId: string | null
      team: { members: Array<{ userId: string }> } | null
    }>,
    ctx: {
      activeAgents: ReadonlySet<string>
      teammates: ReadonlySet<string>
      fallback: InactiveFallback
    },
  ): boolean {
    const { activeAgents, teammates, fallback } = ctx
    for (const rule of rules) {
      const c = (rule.conditions ?? {}) as {
        connectionId?: string
        governorate?: string
        amountMin?: number
        amountMax?: number
      }
      if (c.connectionId && c.connectionId !== order.connection_id) continue
      if (
        c.governorate &&
        (order.shipping_gov ?? '').toLowerCase() !== c.governorate.toLowerCase()
      ) {
        continue
      }
      const total = Number(order.total_amount ?? 0)
      if (c.amountMin != null && total < c.amountMin) continue
      if (c.amountMax != null && total > c.amountMax) continue

      if (rule.targetType === 'POOL') return true
      if (rule.targetType === 'AGENT') {
        if (!rule.targetId || rule.targetId === agentUserId) return true
        if (activeAgents.has(rule.targetId)) return false
        if (fallback === 'ANY_ONLINE') return true
        return fallback === 'SAME_TEAM' && teammates.has(rule.targetId)
      }
      if (rule.targetType === 'TEAM') {
        const members = rule.team?.members ?? []
        if (members.some((m) => m.userId === agentUserId)) return true
        if (members.some((m) => activeAgents.has(m.userId))) return false
        return fallback === 'ANY_ONLINE'
      }
      return true
    }
    return true
  }

  /**
   * Soft preference: hide a due callback from other agents only while the original
   * scheduler is ONLINE (active within the tenant's inactivity window) and has no CURRENT lock.
   * If busy/offline/inactive → anyone may claim.
   */
  private softPreferOriginalSql(agentUserId: string, inactiveAfterMinutes: number): string {
    const aid = agentUserId.replace(/'/g, "''")
    // Hold the due callback for the original agent only while they are ONLINE and free
    // (no CURRENT/PREFETCH lock). Busy/offline → any agent may claim.
    return `
      AND NOT (
        o."callbackAt" IS NOT NULL
        AND o."callbackAt" <= ${this.sqlNow}
        AND EXISTS (
          SELECT 1
          FROM "ConfirmationAttempt" ca
          INNER JOIN "AgentPresence" ap
            ON ap."tenantId" = o."tenantId"
           AND ap."userId" = ca."agentUserId"
           AND ap.status = 'ONLINE'
           AND ap."updatedAt" > ${this.sqlNow} - INTERVAL '${Math.round(inactiveAfterMinutes)} minutes'
          WHERE ca."orderId" = o.id
            AND ca."undoneAt" IS NULL
            AND ca."agentUserId" <> '${aid}'
            AND ca."createdAt" = (
              SELECT MAX(ca2."createdAt") FROM "ConfirmationAttempt" ca2
              WHERE ca2."orderId" = o.id AND ca2."undoneAt" IS NULL
            )
            AND NOT EXISTS (
              SELECT 1 FROM "ConfirmationLock" clx
              WHERE clx."agentUserId" = ca."agentUserId"
                AND clx."tenantId" = o."tenantId"
                AND clx.kind IN ('CURRENT'::"ConfirmationLockKind", 'PREFETCH'::"ConfirmationLockKind")
                AND clx."expiresAt" > ${this.lockSqlNow}
            )
        )
      )
    `
  }

  /**
   * Acquire or renew ConfirmationPhoneLock for this agent.
   * Never steals an unexpired lock from another agent. Uses pg_advisory_xact_lock
   * so concurrent claim TXs serialize per phone (avoids upsert deadlocks).
   */
  private async acquirePhoneLock(
    tx: Prisma.TransactionClient,
    args: {
      tenantId: string
      agentUserId: string
      sessionId: string
      phoneNormalized: string
      ttlMs?: number
    },
  ): Promise<boolean> {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        hashtext(${args.tenantId}),
        hashtext(${args.phoneNormalized})
      )
    `
    return atomicUpsertPhoneLock(tx, {
      tenantId: args.tenantId,
      phoneNormalized: args.phoneNormalized,
      agentUserId: args.agentUserId,
      sessionId: args.sessionId,
      ttlMs: args.ttlMs ?? LOCK_TTL_MS,
    })
  }

  private async lockPhoneAndSiblings(
    tx: Prisma.TransactionClient,
    args: {
      tenantId: string
      agentUserId: string
      sessionId: string
      phoneNormalized: string
      primaryOrderId: string
      prefs?: ConfirmationPrefs
    },
  ) {
    await this.acquirePhoneLock(tx, {
      tenantId: args.tenantId,
      agentUserId: args.agentUserId,
      sessionId: args.sessionId,
      phoneNormalized: args.phoneNormalized,
      ttlMs: LOCK_TTL_MS,
    })

    const siblings = await tx.order.findMany({
      where: {
        tenantId: args.tenantId,
        isCod: true,
        unreachableAt: null,
        needsReviewAt: null,
        id: { not: args.primaryOrderId },
        ...this.boutiqueWhere(args.prefs),
        AND: [claimableStatusDueWhere()],
        OR: [
          { phoneNormalized: args.phoneNormalized },
          { phoneNormalized: null, customerPhone: { contains: args.phoneNormalized.slice(-8) } },
        ],
      },
      select: { id: true, customerPhone: true },
      take: 20,
    })

    for (const s of siblings) {
      const sn = normalizeTnPhone(s.customerPhone)
      if (sn !== args.phoneNormalized) continue
      // NEVER wait on a sibling Order row held by another claim TX (FOR UPDATE) —
      // that + phone advisory lock = classic 40P01 deadlock under multi-agent load.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Order" WHERE id = ${s.id} FOR UPDATE SKIP LOCKED
      `
      if (!locked.length) continue

      await atomicUpsertOrderLock(tx, {
        orderId: s.id,
        tenantId: args.tenantId,
        agentUserId: args.agentUserId,
        sessionId: args.sessionId,
        kind: ConfirmationLockKind.SIBLING,
        phoneNormalized: args.phoneNormalized,
        ttlMs: LOCK_TTL_MS,
      })
    }
  }

  /**
   * One round trip for confirmation sidebar nav-badge (due / later / blocked / next callback).
   * Matches ConfirmationService.countEligible + legacy Prisma counts.
   */
  async aggregateNavBadge(args: {
    tenantId: string
    agentUserId: string
    prefs: ConfirmationPrefs
    settings: TenantConfirmationSettingsDto
    now?: Date
  }): Promise<{
    dueNow: number
    scheduledLater: number
    blocked: number
    nextCallbackAt: string | null
    nextCallbackRef: string | null
  }> {
    const now = args.now ?? new Date()
    const filters = this.buildSqlFilters(args.prefs, args.settings, undefined, undefined, 4)
    const boutique = this.boutiqueSqlInline('o', args.prefs)
    const laterBoutique = boutique
    const claimable = claimableWhereSql(this.sqlNow)
    const exclusions = claimableBaseExclusionsSql()
    const statusDue = claimableStatusDueSql(this.sqlNow)
    const laterSql = scheduledLaterSql(this.sqlNow)
    const blockedReviewSql = blockedNeedsReviewSql()

    const dueLockSql = `AND NOT EXISTS (
          SELECT 1 FROM "ConfirmationLock" cl
          WHERE cl."orderId" = o.id AND cl."expiresAt" > ${this.lockSqlNow}
        )`
    const duePhoneSql = `AND NOT EXISTS (
          SELECT 1 FROM "ConfirmationPhoneLock" pl
          WHERE pl."tenantId" = $1
            AND pl."expiresAt" > ${this.lockSqlNow}
            AND pl."agentUserId" <> $3
            AND length(right(regexp_replace(pl."phoneNormalized", '[^0-9]', '', 'g'), 8)) = 8
            AND o."customerPhone" LIKE '%' || right(regexp_replace(pl."phoneNormalized", '[^0-9]', '', 'g'), 8)
        )`

    const rows = await this.prisma.$queryRawUnsafe<
      Array<{
        dueNow: number
        scheduledLater: number
        blockedReview: number
        lockedByOther: number
        nextCallbackAt: Date | null
        nextCallbackRef: string | null
      }>
    >(
      `
      SELECT
        (
          SELECT COUNT(*)::int FROM "Order" o
          LEFT JOIN "Boutique" b ON b.id = o."boutiqueId"
          WHERE o."isCod" = true
            AND ${claimable}
            ${filters.sql}
            ${dueLockSql}
            ${duePhoneSql}
        ) AS "dueNow",
        (
          SELECT COUNT(*)::int FROM "Order" o
          LEFT JOIN "Boutique" b ON b.id = o."boutiqueId"
          WHERE o."tenantId" = $1
            AND o."isCod" = true
            ${exclusions}
            AND ${laterSql}
            ${laterBoutique}
        ) AS "scheduledLater",
        (
          SELECT COUNT(*)::int FROM "Order" o
          WHERE o."tenantId" = $1
            AND o."isCod" = true
            AND ${blockedReviewSql}
            ${boutique}
        ) AS "blockedReview",
        (
          SELECT COUNT(*)::int FROM "Order" o
          LEFT JOIN "Boutique" b ON b.id = o."boutiqueId"
          WHERE o."isCod" = true
            AND o."tenantId" = $1
            ${exclusions}
            AND ${statusDue}
            AND EXISTS (
              SELECT 1 FROM "ConfirmationLock" cl
              WHERE cl."orderId" = o.id
                AND cl."expiresAt" > ${this.lockSqlNow}
                AND cl."agentUserId" <> $3
            )
            ${boutique}
        ) AS "lockedByOther",
        (
          SELECT o."callbackAt" FROM "Order" o
          LEFT JOIN "Boutique" b ON b.id = o."boutiqueId"
          WHERE o."tenantId" = $1
            AND o."isCod" = true
            ${exclusions}
            AND ${laterSql}
            ${laterBoutique}
          ORDER BY o."callbackAt" ASC
          LIMIT 1
        ) AS "nextCallbackAt",
        (
          SELECT o."externalNumber" FROM "Order" o
          LEFT JOIN "Boutique" b ON b.id = o."boutiqueId"
          WHERE o."tenantId" = $1
            AND o."isCod" = true
            ${exclusions}
            AND ${laterSql}
            ${laterBoutique}
          ORDER BY o."callbackAt" ASC
          LIMIT 1
        ) AS "nextCallbackRef"
      `,
      args.tenantId,
      now,
      args.agentUserId,
      ...filters.params,
    )
    const row = rows[0]!
    const blockedReview = Number(row.blockedReview) || 0
    const lockedByOther = Number(row.lockedByOther) || 0
    return {
      dueNow: Number(row.dueNow) || 0,
      scheduledLater: Number(row.scheduledLater) || 0,
      blocked: blockedReview + lockedByOther,
      nextCallbackAt: row.nextCallbackAt ? new Date(row.nextCallbackAt).toISOString() : null,
      nextCallbackRef: row.nextCallbackRef ? String(row.nextCallbackRef) : null,
    }
  }

  private buildSqlFilters(
    prefs: ConfirmationPrefs,
    settings: TenantConfirmationSettingsDto,
    excludeOrderId?: string,
    excludePhone?: string | null,
    paramStart = 4,
  ): { sql: string; params: unknown[] } {
    const parts: string[] = []
    const params: unknown[] = []
    let i = paramStart // default: $1 tenant, $2 now, $3 agent already used

    if (excludeOrderId) {
      parts.push(`AND o.id <> $${i}`)
      params.push(excludeOrderId)
      i += 1
    }
    if (excludePhone) {
      parts.push(`AND regexp_replace(o."customerPhone", '[^0-9+]', '', 'g') <> $${i}`)
      params.push(excludePhone)
      i += 1
    }

    // Recherche (toujours) — n°, téléphone, client.
    const q = prefs.q?.trim()
    if (q) {
      const digits = q.replace(/\D/g, '')
      parts.push(`AND (
        o."customerName" ILIKE $${i}
        OR o."externalNumber" ILIKE $${i}
        OR o.id ILIKE $${i}
        ${digits ? `OR o."customerPhone" LIKE $${i + 1}` : ''}
      )`)
      params.push(`%${q}%`)
      i += 1
      if (digits) {
        params.push(`%${digits}%`)
        i += 1
      }
    }

    // Focus priorité (vue file, pas cherry-pick montant).
    if (prefs.priority === 'callbacks') {
      parts.push(`AND o."callbackAt" IS NOT NULL AND o."callbackAt" <= ${this.sqlNow}`)
    } else if (prefs.priority === 'sla') {
      const slaHours = Math.max(1, Math.round(settings.slaHours || 24))
      parts.push(
        `AND o.status = 'PENDING' AND o."createdAt" <= ${this.sqlNow} - INTERVAL '${slaHours} hours'`,
      )
    } else if (prefs.priority === 'new') {
      parts.push(`AND o.status = 'PENDING' AND COALESCE(o."attemptCount", 0) = 0 AND o."callbackAt" IS NULL`)
    }

    // Marque (global switcher / filtre file) — toujours appliqué quand présent.
    if (prefs.boutiqueIds) {
      if (prefs.boutiqueIds.length) {
        parts.push(`AND o."boutiqueId" = ANY($${i}::text[])`)
        params.push(prefs.boutiqueIds)
        i += 1
      } else {
        parts.push('AND FALSE')
      }
    } else if (prefs.boutiqueId) {
      parts.push(`AND o."boutiqueId" = $${i}`)
      params.push(prefs.boutiqueId)
      i += 1
    }

    // Filtres agents (canal / gov / montants / tentatives) si le manager les autorise.
    if (settings.allowAgentFilters) {
      if (prefs.connectionId) {
        parts.push(`AND o."connectionId" = $${i}`)
        params.push(prefs.connectionId)
        i += 1
      }
      if (prefs.source) {
        parts.push(`AND o.source = $${i}`)
        params.push(prefs.source)
        i += 1
      }
      if (prefs.governorate) {
        parts.push(`AND LOWER(o."shippingGov") = LOWER($${i})`)
        params.push(prefs.governorate)
        i += 1
      }
      if (prefs.amountMin != null) {
        parts.push(`AND o.total >= $${i}`)
        params.push(prefs.amountMin)
        i += 1
      }
      if (prefs.amountMax != null) {
        parts.push(`AND o.total <= $${i}`)
        params.push(prefs.amountMax)
        i += 1
      }
      if (prefs.attemptsMax != null) {
        parts.push(`AND o."attemptCount" <= $${i}`)
        params.push(prefs.attemptsMax)
        i += 1
      }
    }

    return { sql: parts.join('\n'), params }
  }
}
