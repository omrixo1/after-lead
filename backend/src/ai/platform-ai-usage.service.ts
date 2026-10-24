import { Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'
import { AI_FEATURE_ASSISTANT, AI_PLAN_QUOTAS, monthWindow } from './ai.constants'

@Injectable()
export class PlatformAiUsageService {
  constructor(private readonly prisma: PrismaService) {}

  async summary() {
    const { from, to } = monthWindow()
    const [byTenant, totals] = await Promise.all([
      this.prisma.aiUsageLog.groupBy({
        by: ['tenantId'],
        where: {
          feature: AI_FEATURE_ASSISTANT,
          createdAt: { gte: from, lt: to },
        },
        _sum: {
          messageCount: true,
          inputTokens: true,
          outputTokens: true,
        },
        orderBy: { _sum: { messageCount: 'desc' } },
        take: 50,
      }),
      this.prisma.aiUsageLog.aggregate({
        where: {
          feature: AI_FEATURE_ASSISTANT,
          createdAt: { gte: from, lt: to },
        },
        _sum: {
          messageCount: true,
          inputTokens: true,
          outputTokens: true,
        },
      }),
    ])

    const tenantIds = byTenant.map((r) => r.tenantId)
    const tenants = await this.prisma.tenant.findMany({
      where: { id: { in: tenantIds } },
      select: { id: true, name: true, slug: true, aiPlan: true },
    })
    const tenantMap = new Map(tenants.map((t) => [t.id, t]))

    return {
      period: { from, to },
      totals: {
        messages: totals._sum.messageCount ?? 0,
        inputTokens: totals._sum.inputTokens ?? 0,
        outputTokens: totals._sum.outputTokens ?? 0,
      },
      tenants: byTenant.map((row) => {
        const t = tenantMap.get(row.tenantId)
        const plan = t?.aiPlan ?? 'FREE'
        const limits = AI_PLAN_QUOTAS[plan]
        const messages = row._sum.messageCount ?? 0
        const tokens =
          (row._sum.inputTokens ?? 0) + (row._sum.outputTokens ?? 0)
        return {
          tenantId: row.tenantId,
          name: t?.name ?? row.tenantId,
          slug: t?.slug ?? null,
          plan,
          messages,
          messagesLimit: limits.messages,
          tokens,
          tokensLimit: limits.tokens,
        }
      }),
    }
  }
}
