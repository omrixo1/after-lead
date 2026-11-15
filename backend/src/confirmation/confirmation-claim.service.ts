import { Injectable, Logger } from '@nestjs/common'
import {
  AgentPresenceStatus,
  AppConnectionStatus,
  ConfirmationLockKind,
  OrderStatus,
  Prisma,
  type ConfirmationSession,
} from '@prisma/client'

import { normalizeTnPhone } from '../apps/core/normalized-order'
import { PrismaService } from '../prisma/prisma.service'
import { AgentScoreService } from './agent-score.service'
import { ConfirmationQueueEventsService } from './confirmation-queue-events.service'
import type { AgentPrioritySettings } from './agent-priority'
import { resolveAgentPrioritySettings } from './agent-priority'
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

type ClaimRow = {
  id: string
  customer_phone: string
  claim_tier?: number
  connection_id?: string | null
  shipping_gov?: string | null
  total_amount?: number
}

@Injectable()
export class ConfirmationClaimService {
  private readonly logger = new Logger(ConfirmationClaimService.name)

  /**
   * Prisma `DateTime` → Postgres `timestamp without time zone` (UTC wall clock).
   * Bound `$2` is a JS Date (sent as timestamptz). Comparing timestamptz to
   * `timestamp` uses the session TimeZone (e.g. Africa/Tunis) and shifts by +1h,
   * which wrongly treats a “+60 min” callback as already due. Always compare in UTC.
   */
  private readonly sqlNow = `(($2)::timestamptz AT TIME ZONE 'UTC')`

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
  async releaseExpired() {
    const now = new Date()
    const expired = await this.prisma.confirmationLock.findMany({
      where: { expiresAt: { lte: now } },
      select: { tenantId: true },
      distinct: ['tenantId'],
    })
    // Sérialisé pour limiter les connexions pool (Supabase session mode).
    const locks = await this.prisma.confirmationLock.deleteMany({
      where: { expiresAt: { lte: now } },
    })
    const phones = await this.prisma.confirmationPhoneLock.deleteMany({
      where: { expiresAt: { lte: now } },
    })
    if (locks.count > 0) {
      for (const { tenantId } of expired) {
        this.queueEvents.notifyOrderAvailable(tenantId, { reason: 'lock_released' })
      }
    }
    return { locks: locks.count, phones: phones.count }
  }

  async releaseAgentLocks(args: {
    tenantId: string
    agentUserId: string
    sessionId?: string
  }) {
    const whereLock: Prisma.ConfirmationLockWhereInput = {
      tenantId: args.tenantId,
      agentUserId: args.agentUserId,
      ...(args.sessionId ? { sessionId: args.sessionId } : {}),
    }
    const wherePhone: Prisma.ConfirmationPhoneLockWhereInput = {
      tenantId: args.tenantId,
      agentUserId: args.agentUserId,
      ...(args.sessionId ? { sessionId: args.sessionId } : {}),
    }
    await this.prisma.$transaction([
      this.prisma.confirmationLock.deleteMany({ where: whereLock }),
      this.prisma.confirmationPhoneLock.deleteMany({ where: wherePhone }),
    ])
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
  private async adoptAgentLocks(agentUserId: string, sessionId: string) {
    const now = new Date()
    await this.prisma.confirmationLock.updateMany({
      where: { agentUserId, expiresAt: { gt: now }, NOT: { sessionId } },
      data: { sessionId },
    })
    await this.prisma.confirmationPhoneLock.updateMany({
      where: { agentUserId, expiresAt: { gt: now }, NOT: { sessionId } },
      data: { sessionId },
    })
  }

  async claimNext(args: {
    tenantId: string
    agentUserId: string
    session: ConfirmationSession
    prefs: ConfirmationPrefs
    settings: TenantConfirmationSettingsDto
  }): Promise<{ currentOrderId: string | null; prefetchedOrderId: string | null }> {
    await this.releaseExpired()
    // No session-level pg_advisory_lock: unsafe with Supabase transaction pooler.
    // Serialization = in-TX pg_advisory_xact_lock + SKIP LOCKED + agent CURRENT/PREFETCH uniques.
    let lastErr: unknown
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        return await this.claimNextLocked(args)
      } catch (err) {
        lastErr = err
        const retryable = this.isDeadlockError(err) || this.isAgentLockUniqueError(err)
        if (!retryable || attempt === 5) throw err
        // After a racing same-agent CURRENT insert, adopt the winner's lock.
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
              await this.adoptAgentLocks(args.agentUserId, args.session.id)
            }
            const pref = await this.prisma.confirmationLock.findFirst({
              where: {
                agentUserId: args.agentUserId,
                kind: ConfirmationLockKind.PREFETCH,
                expiresAt: { gt: new Date() },
              },
            })
            return {
              currentOrderId: existing.orderId,
              prefetchedOrderId: pref?.orderId ?? null,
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
    return (
      (msg.includes('P2002') || msg.includes('Unique constraint')) &&
      (msg.includes('agentUserId') || msg.includes('ConfirmationLock_agent_'))
    )
  }

  private async claimNextLocked(args: {
    tenantId: string
    agentUserId: string
    session: ConfirmationSession
    prefs: ConfirmationPrefs
    settings: TenantConfirmationSettingsDto
  }): Promise<{ currentOrderId: string | null; prefetchedOrderId: string | null }> {
    // Any CURRENT for this agent (all tabs / sessions) — share, do not re-claim.
    const existingCurrent = await this.prisma.confirmationLock.findFirst({
      where: {
        agentUserId: args.agentUserId,
        kind: ConfirmationLockKind.CURRENT,
        expiresAt: { gt: new Date() },
      },
    })
    if (existingCurrent) {
      if (existingCurrent.sessionId !== args.session.id) {
        await this.adoptAgentLocks(args.agentUserId, args.session.id)
      }
      const pref = await this.prisma.confirmationLock.findFirst({
        where: {
          agentUserId: args.agentUserId,
          kind: ConfirmationLockKind.PREFETCH,
          expiresAt: { gt: new Date() },
        },
      })
      if (pref) {
        return {
          currentOrderId: existingCurrent.orderId,
          prefetchedOrderId: pref.orderId,
        }
      }
      const prefetchedOrderId = await this.tryPrefetch({
        ...args,
        excludeOrderId: existingCurrent.orderId,
        excludePhone: existingCurrent.phoneNormalized,
      })
      return {
        currentOrderId: existingCurrent.orderId,
        prefetchedOrderId,
      }
    }

    // Promote prefetch → CURRENT if still valid — unless pool has a better tier.
    const prefExisting = await this.prisma.confirmationLock.findFirst({
      where: {
        agentUserId: args.agentUserId,
        kind: ConfirmationLockKind.PREFETCH,
        expiresAt: { gt: new Date() },
      },
    })
    if (prefExisting) {
      if (prefExisting.sessionId !== args.session.id) {
        await this.adoptAgentLocks(args.agentUserId, args.session.id)
      }
      const shouldKeep = await this.shouldPromotePrefetch({
        tenantId: args.tenantId,
        agentUserId: args.agentUserId,
        prefs: args.prefs,
        settings: args.settings,
        prefetchOrderId: prefExisting.orderId,
        excludePhone: prefExisting.phoneNormalized,
      })
      if (shouldKeep) {
        const phone = prefExisting.phoneNormalized
        await this.prisma.$transaction(async (tx) => {
          await tx.confirmationLock.update({
            where: { orderId: prefExisting.orderId },
            data: {
              kind: ConfirmationLockKind.CURRENT,
              sessionId: args.session.id,
              expiresAt: new Date(Date.now() + LOCK_TTL_MS),
            },
          })
          if (phone) {
            await this.lockPhoneAndSiblings(tx, {
              tenantId: args.tenantId,
              agentUserId: args.agentUserId,
              sessionId: args.session.id,
              phoneNormalized: phone,
              primaryOrderId: prefExisting.orderId,
            })
          }
        })
        // Await prefetch so a fast follow-up /next|outcome does not race an empty pool.
        const nextPrefetchId = await this.tryPrefetch({
          ...args,
          excludeOrderId: prefExisting.orderId,
          excludePhone: phone,
        })
        return { currentOrderId: prefExisting.orderId, prefetchedOrderId: nextPrefetchId }
      }
      // Pool better → drop prefetch and claim fresh.
      await this.prisma.confirmationLock.deleteMany({
        where: { orderId: prefExisting.orderId, kind: ConfirmationLockKind.PREFETCH },
      })
    }

    const multiStore = await this.countConnectedStores(args.tenantId)

    const claimed = await this.claimOneAtomic({
      ...args,
      kind: ConfirmationLockKind.CURRENT,
      ttlMs: LOCK_TTL_MS,
      multiStore,
    })
    if (!claimed) {
      return { currentOrderId: null, prefetchedOrderId: null }
    }

    const prefetchedOrderId = await this.tryPrefetch({
      ...args,
      excludeOrderId: claimed.id,
      excludePhone: normalizeTnPhone(claimed.customer_phone),
      multiStore,
    })
    return { currentOrderId: claimed.id, prefetchedOrderId }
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
    await this.releaseExpired()
    const multiStore = await this.countConnectedStores(args.tenantId)

    const pref = await this.prisma.confirmationLock.findFirst({
      where: {
        agentUserId: args.agentUserId,
        kind: ConfirmationLockKind.PREFETCH,
        expiresAt: { gt: new Date() },
      },
    })
    if (pref) {
      const phone = pref.phoneNormalized
      await this.prisma.$transaction(async (tx) => {
        await tx.confirmationLock.update({
          where: { orderId: pref.orderId },
          data: {
            kind: ConfirmationLockKind.CURRENT,
            sessionId: args.session.id,
            expiresAt: new Date(Date.now() + LOCK_TTL_MS),
          },
        })
        if (phone) {
          await this.lockPhoneAndSiblings(tx, {
            tenantId: args.tenantId,
            agentUserId: args.agentUserId,
            sessionId: args.session.id,
            phoneNormalized: phone,
            primaryOrderId: pref.orderId,
          })
        }
      })
      // Fill N+2 in background — response must stay fast for optimistic UI.
      void this.tryPrefetch({
        ...args,
        excludeOrderId: pref.orderId,
        excludePhone: phone,
        multiStore,
      }).catch(() => undefined)
      return { currentOrderId: pref.orderId, prefetchedOrderId: null }
    }

    const claimed = await this.claimOneAtomic({
      ...args,
      kind: ConfirmationLockKind.CURRENT,
      ttlMs: LOCK_TTL_MS,
      multiStore,
    })
    if (!claimed) return { currentOrderId: null, prefetchedOrderId: null }
    void this.tryPrefetch({
      ...args,
      excludeOrderId: claimed.id,
      excludePhone: normalizeTnPhone(claimed.customer_phone),
      multiStore,
    }).catch(() => undefined)
    return { currentOrderId: claimed.id, prefetchedOrderId: null }
  }

  private async countConnectedStores(tenantId: string): Promise<number> {
    return this.prisma.appConnection.count({
      where: { tenantId, status: AppConnectionStatus.CONNECTED },
    })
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
    if (prefOrder.status === OrderStatus.PENDING) {
      if (prefOrder.callbackAt && prefOrder.callbackAt > now) return false
    } else if (prefOrder.status === OrderStatus.POSTPONED) {
      if (!prefOrder.callbackAt || prefOrder.callbackAt > now) return false
    } else {
      return false
    }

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
        AND (
          (o.status = 'PENDING' AND (o."callbackAt" IS NULL OR o."callbackAt" <= ${this.sqlNow}))
          OR (o.status = 'POSTPONED' AND o."callbackAt" IS NOT NULL AND o."callbackAt" <= ${this.sqlNow})
        )
        AND NOT (o.tags @> ARRAY['confirmation:shipper']::text[])
        AND COALESCE(b."confirmationBy", 'AFTER_LEAD'::"FulfillmentConfirmationBy") <> 'PROVIDER'::"FulfillmentConfirmationBy"
        AND NOT EXISTS (
          SELECT 1 FROM "ConfirmationLock" cl
          WHERE cl."orderId" = o.id AND cl."expiresAt" > ${this.sqlNow}
        )
        AND NOT EXISTS (
          SELECT 1 FROM "ConfirmationPhoneLock" pl
          WHERE pl."tenantId" = o."tenantId"
            AND pl."phoneNormalized" = regexp_replace(o."customerPhone", '[^0-9+]', '', 'g')
            AND pl."expiresAt" > ${this.sqlNow}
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

    const gate = await this.agentGateSql({
      tenantId: args.tenantId,
      agentUserId: args.agentUserId,
      settings: args.settings,
    })

    return this.prisma.$transaction(
      async (tx) => {
        // Serialize concurrent /next from the same agent (2 tabs) — prevents
        // P2002 on ConfirmationLock_agent_current_uidx which aborts the TX.
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(
            hashtext(${`confirmation-claim:${args.agentUserId}`}),
            hashtext(${String(args.kind)})
          )
        `
        const agentHeldRows = await tx.$queryRaw<
          Array<{ orderId: string; sessionId: string; phoneNormalized: string | null }>
        >`
          SELECT "orderId", "sessionId", "phoneNormalized"
          FROM "ConfirmationLock"
          WHERE "agentUserId" = ${args.agentUserId}
            AND kind = ${args.kind}::"ConfirmationLockKind"
            AND "expiresAt" > ${now}
          FOR UPDATE
        `
        if (agentHeldRows[0]) {
          const held = agentHeldRows[0]
          const heldOrder = await tx.order.findFirst({
            where: { id: held.orderId },
            select: {
              id: true,
              customerPhone: true,
              connectionId: true,
              shippingGov: true,
              total: true,
            },
          })
          if (heldOrder) {
            if (held.sessionId !== args.session.id) {
              await tx.confirmationLock.update({
                where: { orderId: held.orderId },
                data: { sessionId: args.session.id },
              })
            }
            return {
              id: heldOrder.id,
              customer_phone: heldOrder.customerPhone,
              connection_id: heldOrder.connectionId,
              shipping_gov: heldOrder.shippingGov,
              total_amount: heldOrder.total != null ? Number(heldOrder.total) : undefined,
            }
          }
        }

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
              AND (
                (o.status = 'PENDING' AND (o."callbackAt" IS NULL OR o."callbackAt" <= ${this.sqlNow}))
                OR (o.status = 'POSTPONED' AND o."callbackAt" IS NOT NULL AND o."callbackAt" <= ${this.sqlNow})
              )
              AND NOT (o.tags @> ARRAY['confirmation:shipper']::text[])
              AND COALESCE(b."confirmationBy", 'AFTER_LEAD'::"FulfillmentConfirmationBy") <> 'PROVIDER'::"FulfillmentConfirmationBy"
              AND o."confirmedAt" IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM "ConfirmationLock" cl
                WHERE cl."orderId" = o.id AND cl."expiresAt" > ${this.sqlNow}
              )
              AND NOT EXISTS (
                SELECT 1 FROM "ConfirmationPhoneLock" pl
                WHERE pl."tenantId" = o."tenantId"
                  AND pl."phoneNormalized" = regexp_replace(o."customerPhone", '[^0-9+]', '', 'g')
                  AND pl."expiresAt" > ${this.sqlNow}
                  AND pl."agentUserId" <> $3
              )
              AND NOT EXISTS (
                SELECT 1 FROM "ConfirmationAttempt" ca
                WHERE ca."orderId" = o.id
                  AND ca."undoneAt" IS NULL
                  AND ca.outcome IN (
                    'confirmed','cancelled','price_refuse','delivery_refuse',
                    'fake_number','wrong_number','duplicate','product_unavailable',
                    'out_of_zone','test_order'
                  )
              )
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
            rules.length &&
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
          const expiresAt = new Date(Date.now() + args.ttlMs)

          // Phone lock first (advisory xact + no steal) so two agents cannot CURRENT/PREFETCH
          // the same phone; serializes upserts and avoids 40P01 deadlocks under contention.
          if (
            args.kind === ConfirmationLockKind.CURRENT ||
            args.kind === ConfirmationLockKind.PREFETCH
          ) {
            const gotPhone = await this.acquirePhoneLock(tx, {
              tenantId: args.tenantId,
              agentUserId: args.agentUserId,
              sessionId: args.session.id,
              phoneNormalized: phone,
              ttlMs: args.ttlMs,
            })
            if (!gotPhone) {
              // Abort TX so FOR UPDATE on this order is released (do not keep scanning
              // while holding the row — that deadlocks with sibling/phone waiters).
              return null
            }
          }

          // Avoid P2002 inside the TX (Postgres aborts the whole transaction on unique violations).
          const existingLock = await tx.confirmationLock.findUnique({
            where: { orderId: row.id },
          })
          if (existingLock && existingLock.expiresAt > now && existingLock.agentUserId !== args.agentUserId) {
            skipped.add(row.id)
            continue
          }
          if (existingLock) {
            await tx.confirmationLock.update({
              where: { orderId: row.id },
              data: {
                tenantId: args.tenantId,
                agentUserId: args.agentUserId,
                sessionId: args.session.id,
                kind: args.kind,
                phoneNormalized: phone,
                expiresAt,
              },
            })
          } else {
            await tx.confirmationLock.create({
              data: {
                orderId: row.id,
                tenantId: args.tenantId,
                agentUserId: args.agentUserId,
                sessionId: args.session.id,
                kind: args.kind,
                phoneNormalized: phone,
                expiresAt,
              },
            })
          }

          // Siblings only materialize on CURRENT (phone already held above).
          if (args.kind === ConfirmationLockKind.CURRENT && !args.skipSiblings) {
            await this.lockPhoneAndSiblings(tx, {
              tenantId: args.tenantId,
              agentUserId: args.agentUserId,
              sessionId: args.session.id,
              phoneNormalized: phone,
              primaryOrderId: row.id,
            })
          }

          return row
        }
        return null
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 },
    )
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
    if (settings.queueOrder === 'recent') {
      return `ORDER BY ${assignedFirst}o."createdAt" DESC, o.id ASC`
    }
    if (settings.queueOrder === 'oldest') {
      return `ORDER BY ${assignedFirst}o."createdAt" ASC, o.id ASC`
    }
    if (!settings.prioritizeEnabled) {
      return `ORDER BY ${assignedFirst}COALESCE(o."callbackAt", o."createdAt") ASC, o.id ASC`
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
                AND clx."expiresAt" > ${this.sqlNow}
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
    const now = new Date()
    const expiresAt = new Date(Date.now() + (args.ttlMs ?? LOCK_TTL_MS))
    const existing = await tx.confirmationPhoneLock.findUnique({
      where: {
        tenantId_phoneNormalized: {
          tenantId: args.tenantId,
          phoneNormalized: args.phoneNormalized,
        },
      },
    })
    if (existing && existing.expiresAt > now && existing.agentUserId !== args.agentUserId) {
      return false
    }
    if (existing) {
      await tx.confirmationPhoneLock.update({
        where: { id: existing.id },
        data: {
          agentUserId: args.agentUserId,
          sessionId: args.sessionId,
          expiresAt,
        },
      })
    } else {
      await tx.confirmationPhoneLock.create({
        data: {
          tenantId: args.tenantId,
          phoneNormalized: args.phoneNormalized,
          agentUserId: args.agentUserId,
          sessionId: args.sessionId,
          expiresAt,
        },
      })
    }
    return true
  }

  private async lockPhoneAndSiblings(
    tx: Prisma.TransactionClient,
    args: {
      tenantId: string
      agentUserId: string
      sessionId: string
      phoneNormalized: string
      primaryOrderId: string
    },
  ) {
    const expiresAt = new Date(Date.now() + LOCK_TTL_MS)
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
        OR: [
          { status: OrderStatus.PENDING },
          { status: OrderStatus.POSTPONED, callbackAt: { lte: new Date() } },
        ],
        customerPhone: { contains: args.phoneNormalized.slice(-8) },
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

      const existing = await tx.confirmationLock.findUnique({ where: { orderId: s.id } })
      if (existing && existing.expiresAt > new Date() && existing.agentUserId !== args.agentUserId) {
        continue
      }
      if (existing) {
        await tx.confirmationLock.delete({ where: { orderId: s.id } })
      }
      await tx.confirmationLock.create({
        data: {
          orderId: s.id,
          tenantId: args.tenantId,
          agentUserId: args.agentUserId,
          sessionId: args.sessionId,
          kind: ConfirmationLockKind.SIBLING,
          phoneNormalized: args.phoneNormalized,
          expiresAt,
        },
      })
    }
  }

  private buildSqlFilters(
    prefs: ConfirmationPrefs,
    settings: TenantConfirmationSettingsDto,
    excludeOrderId?: string,
    excludePhone?: string | null,
  ): { sql: string; params: unknown[] } {
    const parts: string[] = []
    const params: unknown[] = []
    let i = 4 // $1 tenant, $2 now, $3 agent already used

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
    if (prefs.boutiqueId) {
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
