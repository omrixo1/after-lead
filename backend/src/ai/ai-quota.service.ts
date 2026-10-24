import { HttpException, HttpStatus, Injectable } from '@nestjs/common'
import type { AiPlan } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import {
  AI_FEATURE_ASSISTANT,
  AI_PLAN_QUOTAS,
  monthWindow,
} from './ai.constants'

export type QuotaSnapshot = {
  plan: AiPlan
  messagesUsed: number
  messagesLimit: number
  tokensUsed: number
  tokensLimit: number
  remainingMessages: number
  remainingTokens: number
  exceeded: boolean
  alertLevel: 'ok' | 'warn' | 'exceeded'
  customQuota: boolean
}

@Injectable()
export class AiQuotaService {
  constructor(private readonly prisma: PrismaService) {}

  async snapshot(tenantId: string): Promise<QuotaSnapshot> {
    const [tenant, override] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { aiPlan: true },
      }),
      this.prisma.aiTenantOverride.findUnique({ where: { tenantId } }),
    ])
    const plan = tenant?.aiPlan ?? 'FREE'
    const planLimits = AI_PLAN_QUOTAS[plan]
    const messagesLimit = override?.monthlyMessageQuota ?? planLimits.messages
    const tokensLimit = override?.monthlyTokenQuota ?? planLimits.tokens
    const customQuota = Boolean(
      override?.monthlyMessageQuota != null || override?.monthlyTokenQuota != null,
    )

    const { from, to } = monthWindow()
    const agg = await this.prisma.aiUsageLog.aggregate({
      where: {
        tenantId,
        feature: AI_FEATURE_ASSISTANT,
        createdAt: { gte: from, lt: to },
      },
      _sum: { messageCount: true, inputTokens: true, outputTokens: true },
    })
    const messagesUsed = agg._sum.messageCount ?? 0
    const tokensUsed =
      (agg._sum.inputTokens ?? 0) + (agg._sum.outputTokens ?? 0)
    const exceeded =
      messagesUsed >= messagesLimit || tokensUsed >= tokensLimit
    const warn =
      !exceeded &&
      (messagesUsed >= messagesLimit * 0.8 || tokensUsed >= tokensLimit * 0.8)

    return {
      plan,
      messagesUsed,
      messagesLimit,
      tokensUsed,
      tokensLimit,
      remainingMessages: Math.max(0, messagesLimit - messagesUsed),
      remainingTokens: Math.max(0, tokensLimit - tokensUsed),
      exceeded,
      alertLevel: exceeded ? 'exceeded' : warn ? 'warn' : 'ok',
      customQuota,
    }
  }

  async assertWithinQuota(tenantId: string): Promise<QuotaSnapshot> {
    const snap = await this.snapshot(tenantId)
    if (snap.exceeded) {
      throw new HttpException(
        {
          code: 'AI_QUOTA_EXCEEDED',
          message:
            'Votre quota mensuel d’assistant IA est atteint. Réessayez le mois prochain ou contactez le support pour augmenter le plan.',
          quota: snap,
        },
        HttpStatus.PAYMENT_REQUIRED,
      )
    }
    return snap
  }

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
}
