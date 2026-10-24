import { HttpException } from '@nestjs/common'

import {
  AI_PLAN_QUOTAS,
  mergePlanQuotas,
  nextTunisMidnight,
  tunisDayKey,
  zonedDateTime,
  AI_QUOTA_TZ,
} from './ai.constants'
import { AiQuotaService } from './ai-quota.service'

describe('ai.constants Tunis windows', () => {
  it('dayKey suit Africa/Tunis', () => {
    // 2026-06-15 23:30 UTC = 2026-06-16 00:30 Tunis (UTC+1 summer)
    const lateUtc = new Date(Date.UTC(2026, 5, 15, 23, 30))
    expect(tunisDayKey(lateUtc)).toBe('2026-06-16')
  })

  it('reset à minuit Tunis', () => {
    const noon = zonedDateTime(AI_QUOTA_TZ, 2026, 6, 15, 12, 0)
    const reset = nextTunisMidnight(noon)
    expect(tunisDayKey(reset)).toBe('2026-06-16')
    const parts = reset.toISOString()
    expect(parts).toBeTruthy()
  })

  it('mergePlanQuotas applique les overrides admin', () => {
    const merged = mergePlanQuotas({
      FREE: { dailyTokensPerUser: 9999, monthlyTokens: 111_111 },
    })
    expect(merged.FREE.dailyTokensPerUser).toBe(9999)
    expect(merged.FREE.tokens).toBe(111_111)
    expect(merged.GROWTH.dailyTokensPerUser).toBe(
      AI_PLAN_QUOTAS.GROWTH.dailyTokensPerUser,
    )
  })
})

describe('AiQuotaService hierarchy + reserve', () => {
  function makePrisma(opts: {
    plan?: 'FREE' | 'GROWTH' | 'SCALE'
    tenantDaily?: number | null
    userDaily?: number | null
    oneOff?: { tokens: number; dayKey: string } | null
    platformDaily?: number
    planQuotaDefaults?: unknown
    dailySettled?: number
    dailyReserved?: number
    monthlySettled?: number
    monthlyReserved?: number
    messages?: number
    usageTokens?: number
    /** Simule concurrence : n-ième UPDATE daily échoue. */
    failDailyAfter?: number
  }) {
    let dailyUpdateCount = 0
    const dayKey = tunisDayKey()
    const prisma = {
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ aiPlan: opts.plan ?? 'FREE' }),
      },
      aiTenantOverride: {
        findUnique: jest.fn().mockResolvedValue(
          opts.tenantDaily !== undefined
            ? {
                monthlyMessageQuota: null,
                monthlyTokenQuota: null,
                dailyTokensPerUser: opts.tenantDaily,
              }
            : null,
        ),
      },
      aiPlatformSettings: {
        findUnique: jest.fn().mockResolvedValue({
          defaultDailyTokensPerUser: opts.platformDaily ?? 50_000,
          planQuotaDefaults: opts.planQuotaDefaults ?? null,
        }),
      },
      aiUserQuotaOverride: {
        findUnique: jest.fn().mockResolvedValue(
          opts.userDaily != null || opts.oneOff
            ? {
                dailyTokenQuota: opts.userDaily ?? null,
                oneOffExtraTokens: opts.oneOff?.tokens ?? 0,
                oneOffDayKey: opts.oneOff?.dayKey ?? null,
              }
            : null,
        ),
      },
      aiUsageLog: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: {
            messageCount: opts.messages ?? 0,
            inputTokens: Math.floor((opts.usageTokens ?? 0) / 2),
            outputTokens: Math.ceil((opts.usageTokens ?? 0) / 2),
          },
        }),
        create: jest.fn(),
      },
      aiDailyQuotaLedger: {
        findUnique: jest.fn().mockResolvedValue({
          settledTokens: opts.dailySettled ?? 0,
          reservedTokens: opts.dailyReserved ?? 0,
          hitLimitCount: 0,
        }),
        upsert: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      aiMonthlyQuotaLedger: {
        findUnique: jest.fn().mockResolvedValue({
          settledTokens: opts.monthlySettled ?? 0,
          reservedTokens: opts.monthlyReserved ?? 0,
        }),
        upsert: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
      },
      membership: { findMany: jest.fn().mockResolvedValue([]) },
      $executeRaw: jest.fn().mockImplementation(async () => {
        dailyUpdateCount += 1
        if (opts.failDailyAfter != null && dailyUpdateCount > opts.failDailyAfter) {
          return 0
        }
        return 1
      }),
      $transaction: jest.fn(),
    } as {
      tenant: { findUnique: jest.Mock }
      aiTenantOverride: { findUnique: jest.Mock }
      aiPlatformSettings: { findUnique: jest.Mock }
      aiUserQuotaOverride: { findUnique: jest.Mock }
      aiUsageLog: { aggregate: jest.Mock; create: jest.Mock }
      aiDailyQuotaLedger: {
        findUnique: jest.Mock
        upsert: jest.Mock
        update: jest.Mock
        groupBy: jest.Mock
      }
      aiMonthlyQuotaLedger: {
        findUnique: jest.Mock
        upsert: jest.Mock
        update: jest.Mock
      }
      membership: { findMany: jest.Mock }
      $executeRaw: jest.Mock
      $transaction: jest.Mock
    }
    prisma.$transaction.mockImplementation(
      async (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    )
    const notifications = {
      notifyPlatformAdminsDeduped: jest.fn().mockResolvedValue({ created: 0 }),
    }
    const svc = new AiQuotaService(prisma as never, notifications as never)
    return { svc, prisma, notifications, dayKey }
  }

  it('autorise sous le quota', async () => {
    const { svc } = makePrisma({ messages: 10, usageTokens: 1000 })
    const snap = await svc.assertWithinQuota('t1', 'u1')
    expect(snap.exceeded).toBe(false)
    expect(snap.remainingMessages).toBe(90)
  })

  it('refuse quand le quota messages mensuel est dépassé', async () => {
    const { svc } = makePrisma({ messages: 100, usageTokens: 0 })
    await expect(svc.assertWithinQuota('t1', 'u1')).rejects.toBeInstanceOf(
      HttpException,
    )
  })

  it('refuse quand le quota tokens mensuel est dépassé', async () => {
    const { svc } = makePrisma({ messages: 1, usageTokens: 200_000 })
    await expect(svc.assertWithinQuota('t1', 'u1')).rejects.toBeInstanceOf(
      HttpException,
    )
  })

  it('hiérarchie: user override > tenant > plan', async () => {
    const { svc } = makePrisma({
      plan: 'GROWTH',
      tenantDaily: 40_000,
      userDaily: 12_000,
      dailySettled: 0,
    })
    const snap = await svc.snapshot('t1', 'u1')
    expect(snap.dailyTokensLimit).toBe(12_000)
    expect(snap.dailySource).toBe('user')
  })

  it('hiérarchie: tenant > plan', async () => {
    const { svc } = makePrisma({
      plan: 'FREE',
      tenantDaily: 33_000,
    })
    const snap = await svc.snapshot('t1', 'u1')
    expect(snap.dailyTokensLimit).toBe(33_000)
    expect(snap.dailySource).toBe('tenant')
  })

  it('hiérarchie: plan default', async () => {
    const { svc } = makePrisma({ plan: 'SCALE' })
    const snap = await svc.snapshot('t1', 'u1')
    expect(snap.dailyTokensLimit).toBe(AI_PLAN_QUOTAS.SCALE.dailyTokensPerUser)
    expect(snap.dailySource).toBe('plan')
  })

  it('one-off unblock augmente la limite du jour', async () => {
    const dayKey = tunisDayKey()
    const { svc } = makePrisma({
      plan: 'FREE',
      userDaily: 10_000,
      oneOff: { tokens: 5_000, dayKey },
      dailySettled: 10_000,
    })
    const snap = await svc.snapshot('t1', 'u1')
    expect(snap.dailyTokensLimit).toBe(15_000)
    expect(snap.exceeded).toBe(false)
  })

  it('one-off d’un autre jour est ignoré', async () => {
    const { svc } = makePrisma({
      plan: 'FREE',
      userDaily: 10_000,
      oneOff: { tokens: 5_000, dayKey: '2000-01-01' },
      dailySettled: 10_000,
    })
    const snap = await svc.snapshot('t1', 'u1')
    expect(snap.dailyTokensLimit).toBe(10_000)
    expect(snap.exceeded).toBe(true)
    expect(snap.exceededReason).toBe('daily')
  })

  it('signale warn à 80 % daily', async () => {
    const { svc } = makePrisma({
      plan: 'FREE',
      dailySettled: Math.floor(AI_PLAN_QUOTAS.FREE.dailyTokensPerUser * 0.85),
    })
    const snap = await svc.snapshot('t1', 'u1')
    expect(snap.alertLevel).toBe('warn')
    expect(snap.dailyPercent).toBeGreaterThanOrEqual(80)
  })

  it('reserve refuse si daily saturé (concurrence)', async () => {
    const { svc } = makePrisma({
      plan: 'FREE',
      dailySettled: AI_PLAN_QUOTAS.FREE.dailyTokensPerUser,
      failDailyAfter: 0,
    })
    await expect(
      svc.reserve({ tenantId: 't1', userId: 'u1', estimate: 100 }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'AI_QUOTA_EXCEEDED' }),
    })
  })

  it('reserve + settle enregistre l’usage', async () => {
    const { svc, prisma } = makePrisma({ plan: 'FREE' })
    const reservation = await svc.reserve({
      tenantId: 't1',
      userId: 'u1',
      estimate: 500,
    })
    expect(reservation.estimate).toBe(500)
    await svc.settle({
      tenantId: 't1',
      userId: 'u1',
      reservation,
      inputTokens: 100,
      outputTokens: 50,
      model: 'test-model',
    })
    expect(prisma.aiUsageLog.create).toHaveBeenCalled()
  })

  it('applique le quota custom tenant messages', async () => {
    const prisma = makePrisma({ messages: 50 }).prisma
    prisma.aiTenantOverride.findUnique = jest.fn().mockResolvedValue({
      monthlyMessageQuota: 40,
      monthlyTokenQuota: null,
      dailyTokensPerUser: null,
    })
    const notifications = {
      notifyPlatformAdminsDeduped: jest.fn().mockResolvedValue({ created: 0 }),
    }
    const svc = new AiQuotaService(prisma as never, notifications as never)
    await expect(svc.assertWithinQuota('t1', 'u1')).rejects.toBeInstanceOf(
      HttpException,
    )
  })
})
