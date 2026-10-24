import { HttpException } from '@nestjs/common'

import { AiQuotaService } from './ai-quota.service'

describe('AiQuotaService', () => {
  function makeService(opts: {
    plan?: 'FREE' | 'GROWTH' | 'SCALE'
    messages?: number
    tokens?: number
    override?: {
      monthlyMessageQuota?: number | null
      monthlyTokenQuota?: number | null
    } | null
  }) {
    const prisma = {
      tenant: {
        findUnique: jest.fn().mockResolvedValue({ aiPlan: opts.plan ?? 'FREE' }),
      },
      aiTenantOverride: {
        findUnique: jest.fn().mockResolvedValue(opts.override ?? null),
      },
      aiUsageLog: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: {
            messageCount: opts.messages ?? 0,
            inputTokens: Math.floor((opts.tokens ?? 0) / 2),
            outputTokens: Math.ceil((opts.tokens ?? 0) / 2),
          },
        }),
        create: jest.fn(),
      },
    }
    return new AiQuotaService(prisma as never)
  }

  it('autorise sous le quota', async () => {
    const svc = makeService({ messages: 10, tokens: 1000 })
    const snap = await svc.assertWithinQuota('t1')
    expect(snap.exceeded).toBe(false)
    expect(snap.remainingMessages).toBe(90)
  })

  it('refuse quand le quota messages est dépassé', async () => {
    const svc = makeService({ messages: 100, tokens: 0 })
    await expect(svc.assertWithinQuota('t1')).rejects.toBeInstanceOf(HttpException)
  })

  it('refuse quand le quota tokens est dépassé', async () => {
    const svc = makeService({ messages: 1, tokens: 200_000 })
    await expect(svc.assertWithinQuota('t1')).rejects.toBeInstanceOf(HttpException)
  })

  it('applique le quota custom tenant', async () => {
    const svc = makeService({
      messages: 50,
      tokens: 0,
      override: { monthlyMessageQuota: 40, monthlyTokenQuota: null },
    })
    await expect(svc.assertWithinQuota('t1')).rejects.toBeInstanceOf(HttpException)
  })

  it('signale warn à 80 %', async () => {
    const svc = makeService({ messages: 80, tokens: 0 })
    const snap = await svc.snapshot('t1')
    expect(snap.alertLevel).toBe('warn')
  })
})
