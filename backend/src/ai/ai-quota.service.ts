import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common'
import type { AiPlan, Prisma } from '@prisma/client'

import { NotificationsService } from '../apps/core/notifications.service'
import { PrismaService } from '../prisma/prisma.service'
import {
  AI_FEATURE_ASSISTANT,
  AI_GLOBAL_DEFAULT_DAILY_TOKENS,
  AI_RESERVE_OUTPUT_TOKENS,
  mergePlanQuotas,
  nextTunisMidnight,
  tunisDayKey,
  tunisDayWindow,
  tunisMonthKey,
  tunisMonthWindow,
  type PlanQuotaDefaults,
} from './ai.constants'
import { estimateCostUsd } from './ai-cost'

export type QuotaSnapshot = {
  plan: AiPlan
  messagesUsed: number
  messagesLimit: number
  tokensUsed: number
  tokensLimit: number
  remainingMessages: number
  remainingTokens: number
  dailyTokensUsed: number
  dailyTokensLimit: number
  dailyPercent: number
  remainingDailyTokens: number
  exceeded: boolean
  exceededReason: 'daily' | 'monthly' | null
  alertLevel: 'ok' | 'warn' | 'exceeded'
  customQuota: boolean
  dailySource: 'user' | 'tenant' | 'plan' | 'global'
  resetAt: string
}

export type QuotaReservation = {
  dayKey: string
  monthKey: string
  estimate: number
}

type ResolvedLimits = {
  plan: AiPlan
  messagesLimit: number
  monthlyTokensLimit: number
  dailyTokensLimit: number
  dailySource: QuotaSnapshot['dailySource']
  customQuota: boolean
  oneOffExtra: number
  planLimits: PlanQuotaDefaults
}

@Injectable()
export class AiQuotaService {
  private readonly logger = new Logger(AiQuotaService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async snapshot(tenantId: string, userId?: string | null): Promise<QuotaSnapshot> {
    const limits = await this.resolveLimits(tenantId, userId ?? null)
    const day = tunisDayWindow()
    const month = tunisMonthWindow()

    const [monthlyAgg, dailyLedger, monthlyLedger] = await Promise.all([
      this.prisma.aiUsageLog.aggregate({
        where: {
          tenantId,
          feature: AI_FEATURE_ASSISTANT,
          createdAt: { gte: month.from, lt: month.to },
        },
        _sum: { messageCount: true, inputTokens: true, outputTokens: true },
      }),
      userId
        ? this.prisma.aiDailyQuotaLedger.findUnique({
            where: { userId_dayKey: { userId, dayKey: day.dayKey } },
          })
        : Promise.resolve(null),
      this.prisma.aiMonthlyQuotaLedger.findUnique({
        where: {
          tenantId_monthKey: { tenantId, monthKey: month.monthKey },
        },
      }),
    ])

    const messagesUsed = monthlyAgg._sum.messageCount ?? 0
    const usageTokens =
      (monthlyAgg._sum.inputTokens ?? 0) + (monthlyAgg._sum.outputTokens ?? 0)
    const tokensUsed = Math.max(
      usageTokens,
      (monthlyLedger?.settledTokens ?? 0) + (monthlyLedger?.reservedTokens ?? 0),
    )

    const dailyTokensUsed = userId
      ? (dailyLedger?.settledTokens ?? 0) + (dailyLedger?.reservedTokens ?? 0)
      : 0

    const effectiveDailyLimit = limits.dailyTokensLimit + limits.oneOffExtra
    const dailyExceeded =
      Boolean(userId) && dailyTokensUsed >= effectiveDailyLimit
    const monthlyExceeded =
      messagesUsed >= limits.messagesLimit ||
      tokensUsed >= limits.monthlyTokensLimit
    const exceeded = dailyExceeded || monthlyExceeded
    const exceededReason: QuotaSnapshot['exceededReason'] = dailyExceeded
      ? 'daily'
      : monthlyExceeded
        ? 'monthly'
        : null

    const dailyPercent =
      effectiveDailyLimit > 0
        ? Math.min(100, Math.round((dailyTokensUsed / effectiveDailyLimit) * 100))
        : 0
    const monthlyRatio = Math.max(
      limits.messagesLimit ? messagesUsed / limits.messagesLimit : 0,
      limits.monthlyTokensLimit ? tokensUsed / limits.monthlyTokensLimit : 0,
    )
    const warn =
      !exceeded &&
      (dailyPercent >= 80 || monthlyRatio >= 0.8)

    return {
      plan: limits.plan,
      messagesUsed,
      messagesLimit: limits.messagesLimit,
      tokensUsed,
      tokensLimit: limits.monthlyTokensLimit,
      remainingMessages: Math.max(0, limits.messagesLimit - messagesUsed),
      remainingTokens: Math.max(0, limits.monthlyTokensLimit - tokensUsed),
      dailyTokensUsed,
      dailyTokensLimit: effectiveDailyLimit,
      dailyPercent,
      remainingDailyTokens: Math.max(0, effectiveDailyLimit - dailyTokensUsed),
      exceeded,
      exceededReason,
      alertLevel: exceeded ? 'exceeded' : warn ? 'warn' : 'ok',
      customQuota: limits.customQuota,
      dailySource: limits.dailySource,
      resetAt: nextTunisMidnight().toISOString(),
    }
  }

  async assertWithinQuota(
    tenantId: string,
    userId: string,
  ): Promise<QuotaSnapshot> {
    const snap = await this.snapshot(tenantId, userId)
    if (snap.exceeded) {
      throw this.quotaException(snap)
    }
    return snap
  }

  /**
   * Réserve atomiquement `estimate` tokens (daily user + monthly tenant).
   * À appeler avant le LLM ; `settle` / `release` après.
   */
  async reserve(args: {
    tenantId: string
    userId: string
    estimate: number
  }): Promise<QuotaReservation> {
    const estimate = Math.max(1, Math.floor(args.estimate))
    const limits = await this.resolveLimits(args.tenantId, args.userId)
    const dayKey = tunisDayKey()
    const monthKey = tunisMonthKey()
    const dailyLimit = limits.dailyTokensLimit + limits.oneOffExtra
    const monthlyLimit = limits.monthlyTokensLimit

    try {
      await this.prisma.$transaction(async (tx) => {
        await this.ensureDailyLedger(tx, args.tenantId, args.userId, dayKey)
        await this.ensureMonthlyLedger(tx, args.tenantId, monthKey)

        const dailyOk = await tx.$executeRaw`
          UPDATE "AiDailyQuotaLedger"
          SET "reservedTokens" = "reservedTokens" + ${estimate},
              "updatedAt" = CURRENT_TIMESTAMP
          WHERE "userId" = ${args.userId}
            AND "dayKey" = ${dayKey}
            AND ("reservedTokens" + "settledTokens" + ${estimate}) <= ${dailyLimit}
        `
        if (dailyOk === 0) {
          await tx.aiDailyQuotaLedger.update({
            where: { userId_dayKey: { userId: args.userId, dayKey } },
            data: { hitLimitCount: { increment: 1 } },
          })
          throw Object.assign(new Error('DAILY'), { code: 'DAILY' })
        }

        const monthlyOk = await tx.$executeRaw`
          UPDATE "AiMonthlyQuotaLedger"
          SET "reservedTokens" = "reservedTokens" + ${estimate},
              "updatedAt" = CURRENT_TIMESTAMP
          WHERE "tenantId" = ${args.tenantId}
            AND "monthKey" = ${monthKey}
            AND ("reservedTokens" + "settledTokens" + ${estimate}) <= ${monthlyLimit}
        `
        if (monthlyOk === 0) {
          // Rollback daily reservation
          await tx.$executeRaw`
            UPDATE "AiDailyQuotaLedger"
            SET "reservedTokens" = GREATEST(0, "reservedTokens" - ${estimate}),
                "updatedAt" = CURRENT_TIMESTAMP
            WHERE "userId" = ${args.userId} AND "dayKey" = ${dayKey}
          `
          await tx.aiMonthlyQuotaLedger.update({
            where: {
              tenantId_monthKey: { tenantId: args.tenantId, monthKey },
            },
            data: { hitLimitCount: { increment: 1 } },
          })
          throw Object.assign(new Error('MONTHLY'), { code: 'MONTHLY' })
        }
      })
    } catch (err) {
      const code = (err as { code?: string })?.code
      if (code === 'DAILY' || code === 'MONTHLY') {
        const snap = await this.snapshot(args.tenantId, args.userId)
        if (code === 'DAILY') {
          void this.maybeAlertRepeatedHits(args.tenantId)
        }
        throw this.quotaException({
          ...snap,
          exceeded: true,
          exceededReason: code === 'DAILY' ? 'daily' : 'monthly',
          alertLevel: 'exceeded',
        })
      }
      throw err
    }

    return { dayKey, monthKey, estimate }
  }

  async settle(args: {
    tenantId: string
    userId: string
    reservation: QuotaReservation
    inputTokens: number
    outputTokens: number
    model: string
    feature?: string
    estimatedCostUsd?: number
    messageCount?: number
  }) {
    const actual = Math.max(
      0,
      Math.floor(args.inputTokens) + Math.floor(args.outputTokens),
    )
    const { estimate, dayKey, monthKey } = args.reservation

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        UPDATE "AiDailyQuotaLedger"
        SET "reservedTokens" = GREATEST(0, "reservedTokens" - ${estimate}),
            "settledTokens" = "settledTokens" + ${actual},
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "userId" = ${args.userId} AND "dayKey" = ${dayKey}
      `
      await tx.$executeRaw`
        UPDATE "AiMonthlyQuotaLedger"
        SET "reservedTokens" = GREATEST(0, "reservedTokens" - ${estimate}),
            "settledTokens" = "settledTokens" + ${actual},
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "tenantId" = ${args.tenantId} AND "monthKey" = ${monthKey}
      `
      await tx.aiUsageLog.create({
        data: {
          tenantId: args.tenantId,
          userId: args.userId,
          feature: args.feature ?? AI_FEATURE_ASSISTANT,
          model: args.model,
          inputTokens: args.inputTokens,
          outputTokens: args.outputTokens,
          messageCount: args.messageCount ?? 1,
          estimatedCostUsd:
            args.estimatedCostUsd ??
            estimateCostUsd({
              model: args.model,
              inputTokens: args.inputTokens,
              outputTokens: args.outputTokens,
            }),
        },
      })
    })
  }

  async release(args: {
    tenantId: string
    userId: string
    reservation: QuotaReservation
  }) {
    const { estimate, dayKey, monthKey } = args.reservation
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        UPDATE "AiDailyQuotaLedger"
        SET "reservedTokens" = GREATEST(0, "reservedTokens" - ${estimate}),
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "userId" = ${args.userId} AND "dayKey" = ${dayKey}
      `
      await tx.$executeRaw`
        UPDATE "AiMonthlyQuotaLedger"
        SET "reservedTokens" = GREATEST(0, "reservedTokens" - ${estimate}),
            "updatedAt" = CURRENT_TIMESTAMP
        WHERE "tenantId" = ${args.tenantId} AND "monthKey" = ${monthKey}
      `
    })
  }

  /** @deprecated Prefer reserve/settle — kept for non-streaming paths. */
  async recordUsage(args: {
    tenantId: string
    userId: string | null
    model: string
    inputTokens: number
    outputTokens: number
    messageCount?: number
    feature?: string
    estimatedCostUsd?: number
  }) {
    await this.prisma.aiUsageLog.create({
      data: {
        tenantId: args.tenantId,
        userId: args.userId,
        feature: args.feature ?? AI_FEATURE_ASSISTANT,
        model: args.model,
        inputTokens: args.inputTokens,
        outputTokens: args.outputTokens,
        messageCount: args.messageCount ?? 1,
        estimatedCostUsd: args.estimatedCostUsd ?? 0,
      },
    })
  }

  estimateReserveTokens(promptChars: number, maxOutput = AI_RESERVE_OUTPUT_TOKENS) {
    return Math.ceil(promptChars / 4) + maxOutput
  }

  async resolveLimits(
    tenantId: string,
    userId: string | null,
  ): Promise<ResolvedLimits> {
    const [tenant, override, platform, userOverride] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { aiPlan: true },
      }),
      this.prisma.aiTenantOverride.findUnique({ where: { tenantId } }),
      this.prisma.aiPlatformSettings.findUnique({ where: { id: 'default' } }),
      userId
        ? this.prisma.aiUserQuotaOverride.findUnique({
            where: { tenantId_userId: { tenantId, userId } },
          })
        : Promise.resolve(null),
    ])

    const plan = tenant?.aiPlan ?? 'FREE'
    const planLimits = mergePlanQuotas(platform?.planQuotaDefaults)[plan]
    const globalDaily =
      platform?.defaultDailyTokensPerUser ?? AI_GLOBAL_DEFAULT_DAILY_TOKENS

    const messagesLimit = override?.monthlyMessageQuota ?? planLimits.messages
    const monthlyTokensLimit = override?.monthlyTokenQuota ?? planLimits.tokens

    let dailyTokensLimit: number
    let dailySource: QuotaSnapshot['dailySource']
    if (userOverride?.dailyTokenQuota != null) {
      dailyTokensLimit = userOverride.dailyTokenQuota
      dailySource = 'user'
    } else if (override?.dailyTokensPerUser != null) {
      dailyTokensLimit = override.dailyTokensPerUser
      dailySource = 'tenant'
    } else if (planLimits.dailyTokensPerUser > 0) {
      dailyTokensLimit = planLimits.dailyTokensPerUser
      dailySource = 'plan'
    } else {
      dailyTokensLimit = globalDaily
      dailySource = 'global'
    }

    const dayKey = tunisDayKey()
    const oneOffExtra =
      userOverride?.oneOffDayKey === dayKey
        ? Math.max(0, userOverride.oneOffExtraTokens)
        : 0

    const customQuota = Boolean(
      override?.monthlyMessageQuota != null ||
        override?.monthlyTokenQuota != null ||
        override?.dailyTokensPerUser != null ||
        userOverride?.dailyTokenQuota != null,
    )

    return {
      plan,
      messagesLimit,
      monthlyTokensLimit,
      dailyTokensLimit,
      dailySource,
      customQuota,
      oneOffExtra,
      planLimits,
    }
  }

  async teamUsage(tenantId: string) {
    const day = tunisDayWindow()
    const members = await this.prisma.membership.findMany({
      where: { tenantId, disabledAt: null },
      select: {
        role: true,
        user: {
          select: { id: true, email: true, fullName: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    })
    const userIds = members.map((m) => m.user.id)
    const [ledgers, overrides] = await Promise.all([
      this.prisma.aiDailyQuotaLedger.findMany({
        where: { tenantId, dayKey: day.dayKey, userId: { in: userIds } },
      }),
      this.prisma.aiUserQuotaOverride.findMany({
        where: { tenantId, userId: { in: userIds } },
      }),
    ])
    const ledgerMap = new Map(ledgers.map((l) => [l.userId, l]))
    const overrideMap = new Map(overrides.map((o) => [o.userId, o]))

    const rows = []
    for (const m of members) {
      const limits = await this.resolveLimits(tenantId, m.user.id)
      const ledger = ledgerMap.get(m.user.id)
      const used =
        (ledger?.settledTokens ?? 0) + (ledger?.reservedTokens ?? 0)
      const limit = limits.dailyTokensLimit + limits.oneOffExtra
      const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
      rows.push({
        userId: m.user.id,
        email: m.user.email,
        fullName: m.user.fullName,
        role: m.role,
        dailyTokensUsed: used,
        dailyTokensLimit: limit,
        dailyPercent: percent,
        dailySource: limits.dailySource,
        hasUserOverride: Boolean(overrideMap.get(m.user.id)?.dailyTokenQuota != null),
        alertLevel:
          percent >= 100 ? 'exceeded' : percent >= 80 ? 'warn' : ('ok' as const),
      })
    }
    return { dayKey: day.dayKey, resetAt: nextTunisMidnight().toISOString(), users: rows }
  }

  private quotaException(snap: QuotaSnapshot) {
    const dailyMsg =
      'Limite quotidienne atteinte — réinitialisation à minuit. Contactez votre administrateur.'
    const monthlyMsg =
      'Votre quota mensuel d’assistant IA est atteint. Réessayez le mois prochain ou contactez le support pour augmenter le plan.'
    return new HttpException(
      {
        code: 'AI_QUOTA_EXCEEDED',
        reason: snap.exceededReason,
        message: snap.exceededReason === 'daily' ? dailyMsg : monthlyMsg,
        quota: snap,
      },
      HttpStatus.PAYMENT_REQUIRED,
    )
  }

  private async ensureDailyLedger(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string,
    dayKey: string,
  ) {
    await tx.aiDailyQuotaLedger.upsert({
      where: { userId_dayKey: { userId, dayKey } },
      create: {
        tenantId,
        userId,
        dayKey,
        reservedTokens: 0,
        settledTokens: 0,
      },
      update: {},
    })
  }

  private async ensureMonthlyLedger(
    tx: Prisma.TransactionClient,
    tenantId: string,
    monthKey: string,
  ) {
    await tx.aiMonthlyQuotaLedger.upsert({
      where: { tenantId_monthKey: { tenantId, monthKey } },
      create: {
        tenantId,
        monthKey,
        reservedTokens: 0,
        settledTokens: 0,
      },
      update: {},
    })
  }

  /** Alerte upsell si le tenant tape la limite ≥3 jours distincts sur 7. */
  private async maybeAlertRepeatedHits(tenantId: string) {
    try {
      const since = new Date(Date.now() - 7 * 24 * 60 * 60_000)
      const dayKeys: string[] = []
      for (let i = 0; i < 7; i++) {
        dayKeys.push(tunisDayKey(new Date(Date.now() - i * 24 * 60 * 60_000)))
      }
      const hits = await this.prisma.aiDailyQuotaLedger.groupBy({
        by: ['dayKey'],
        where: {
          tenantId,
          dayKey: { in: dayKeys },
          hitLimitCount: { gt: 0 },
          updatedAt: { gte: since },
        },
      })
      if (hits.length < 3) return

      const tenant = await this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { name: true, slug: true },
      })
      await this.notifications.notifyPlatformAdminsDeduped(
        {
          type: 'ai.quota.repeated_hits',
          title: `Quota IA saturé — ${tenant?.name ?? tenantId}`,
          body: `L’espace ${tenant?.name ?? tenantId} a atteint la limite quotidienne IA sur ${hits.length} jours cette semaine. Signal upsell (plan / override).`,
          href: `/merchants/${tenantId}?tab=ai`,
          meta: { tenantId, hitDays: hits.length },
        },
        24 * 60 * 60_000,
      )
    } catch (err) {
      this.logger.warn(`Quota alert failed: ${(err as Error).message}`)
    }
  }
}
