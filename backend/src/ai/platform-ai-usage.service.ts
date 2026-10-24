import { Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'
import { AI_FEATURE_ASSISTANT, AI_PLAN_QUOTAS, monthWindow } from './ai.constants'
import { estimateCostUsd } from './ai-cost'

@Injectable()
export class PlatformAiUsageService {
  constructor(private readonly prisma: PrismaService) {}

  async summary() {
    const { from, to } = monthWindow()
    const [byTenant, byFeature, byDay, totals, overrides] = await Promise.all([
      this.prisma.aiUsageLog.groupBy({
        by: ['tenantId'],
        where: { createdAt: { gte: from, lt: to } },
        _sum: {
          messageCount: true,
          inputTokens: true,
          outputTokens: true,
          estimatedCostUsd: true,
        },
        orderBy: { _sum: { messageCount: 'desc' } },
        take: 100,
      }),
      this.prisma.aiUsageLog.groupBy({
        by: ['feature'],
        where: { createdAt: { gte: from, lt: to } },
        _sum: {
          messageCount: true,
          inputTokens: true,
          outputTokens: true,
          estimatedCostUsd: true,
        },
      }),
      this.prisma.$queryRaw<
        Array<{
          day: Date
          feature: string
          messages: bigint
          tokens: bigint
          cost: number
        }>
      >`
        SELECT date_trunc('day', "createdAt") AS day,
               feature,
               COALESCE(SUM("messageCount"), 0) AS messages,
               COALESCE(SUM("inputTokens" + "outputTokens"), 0) AS tokens,
               COALESCE(SUM("estimatedCostUsd"), 0) AS cost
        FROM "AiUsageLog"
        WHERE "createdAt" >= ${from} AND "createdAt" < ${to}
        GROUP BY 1, 2
        ORDER BY 1 DESC
        LIMIT 90
      `,
      this.prisma.aiUsageLog.aggregate({
        where: { createdAt: { gte: from, lt: to } },
        _sum: {
          messageCount: true,
          inputTokens: true,
          outputTokens: true,
          estimatedCostUsd: true,
        },
      }),
      this.prisma.aiTenantOverride.findMany(),
    ])

    const tenantIds = byTenant.map((r) => r.tenantId)
    const tenants = await this.prisma.tenant.findMany({
      where: { id: { in: tenantIds } },
      select: { id: true, name: true, slug: true, aiPlan: true },
    })
    const tenantMap = new Map(tenants.map((t) => [t.id, t]))
    const overrideMap = new Map(overrides.map((o) => [o.tenantId, o]))

    const tenantRows = byTenant.map((row) => {
      const t = tenantMap.get(row.tenantId)
      const plan = t?.aiPlan ?? 'FREE'
      const o = overrideMap.get(row.tenantId)
      const messagesLimit = o?.monthlyMessageQuota ?? AI_PLAN_QUOTAS[plan].messages
      const tokensLimit = o?.monthlyTokenQuota ?? AI_PLAN_QUOTAS[plan].tokens
      const messages = row._sum.messageCount ?? 0
      const tokens =
        (row._sum.inputTokens ?? 0) + (row._sum.outputTokens ?? 0)
      const cost =
        row._sum.estimatedCostUsd ??
        estimateCostUsd({
          model: 'unknown',
          inputTokens: row._sum.inputTokens ?? 0,
          outputTokens: row._sum.outputTokens ?? 0,
        })
      const ratio = Math.max(
        messagesLimit ? messages / messagesLimit : 0,
        tokensLimit ? tokens / tokensLimit : 0,
      )
      const alertLevel =
        ratio >= 1 ? 'exceeded' : ratio >= 0.8 ? 'warn' : 'ok'
      return {
        tenantId: row.tenantId,
        name: t?.name ?? row.tenantId,
        slug: t?.slug ?? null,
        plan,
        messages,
        messagesLimit,
        tokens,
        tokensLimit,
        estimatedCostUsd: Number(cost),
        alertLevel,
        enabledOverride: o?.enabled ?? null,
      }
    })

    return {
      period: { from, to },
      totals: {
        messages: totals._sum.messageCount ?? 0,
        inputTokens: totals._sum.inputTokens ?? 0,
        outputTokens: totals._sum.outputTokens ?? 0,
        estimatedCostUsd: Number(totals._sum.estimatedCostUsd ?? 0),
      },
      byFeature: byFeature.map((f) => ({
        feature: f.feature,
        messages: f._sum.messageCount ?? 0,
        tokens: (f._sum.inputTokens ?? 0) + (f._sum.outputTokens ?? 0),
        estimatedCostUsd: Number(f._sum.estimatedCostUsd ?? 0),
      })),
      byDay: byDay.map((d) => ({
        day: d.day,
        feature: d.feature,
        messages: Number(d.messages),
        tokens: Number(d.tokens),
        estimatedCostUsd: Number(d.cost),
      })),
      tenants: tenantRows,
      alerts: tenantRows.filter((t) => t.alertLevel !== 'ok'),
      assistantFeature: AI_FEATURE_ASSISTANT,
      planQuotas: AI_PLAN_QUOTAS,
    }
  }
}
