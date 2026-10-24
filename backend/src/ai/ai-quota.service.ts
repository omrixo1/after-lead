import { HttpException, HttpStatus, Injectable } from '@nestjs/common'
import type { AiPlan } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { AI_FEATURE_ASSISTANT, AI_PLAN_QUOTAS, monthWindow } from './ai.constants'

export type QuotaSnapshot = {
  plan: AiPlan
  messagesUsed: number
  messagesLimit: number
  tokensUsed: number
  tokensLimit: number
  remainingMessages: number
  remainingTokens: number
  exceeded: boolean
}

@Injectable()
export class AiQuotaService {
  constructor(private readonly prisma: PrismaService) {}

  async snapshot(tenantId: string): Promise<QuotaSnapshot> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { aiPlan: true },
    })
    const plan = tenant?.aiPlan ?? 'FREE'
    const limits = AI_PLAN_QUOTAS[plan]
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
    const tokensUsed = (agg._sum.inputTokens ?? 0) + (agg._sum.outputTokens ?? 0)
    const exceeded =
      messagesUsed >= limits.messages || tokensUsed >= limits.tokens
    return {
      plan,
      messagesUsed,
      messagesLimit: limits.messages,
      tokensUsed,
      tokensLimit: limits.tokens,
      remainingMessages: Math.max(0, limits.messages - messagesUsed),
      remainingTokens: Math.max(0, limits.tokens - tokensUsed),
      exceeded,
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
  }) {
    await this.prisma.aiUsageLog.create({
      data: {
        tenantId: args.tenantId,
        userId: args.userId,
        feature: AI_FEATURE_ASSISTANT,
        model: args.model,
        inputTokens: args.inputTokens,
        outputTokens: args.outputTokens,
        messageCount: args.messageCount ?? 1,
      },
    })
  }
}
