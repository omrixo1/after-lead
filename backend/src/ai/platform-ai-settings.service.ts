import { Injectable, NotFoundException } from '@nestjs/common'
import { AiPlan, AiProvider, Prisma } from '@prisma/client'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { PrismaService } from '../prisma/prisma.service'
import {
  auditMetaFromRequest,
  PlatformAuditService,
} from '../platform-admin/platform-audit.service'
import type { Request } from 'express'

import { AiPlatformConfigService } from './ai-platform-config.service'
import { AiQuotaService } from './ai-quota.service'
import {
  AI_PLAN_QUOTAS,
  mergePlanQuotas,
  nextTunisMidnight,
  tunisDayKey,
  type PlanQuotaPatch,
} from './ai.constants'
import { PlatformAiUsageService } from './platform-ai-usage.service'

@Injectable()
export class PlatformAiSettingsService {
  constructor(
    private readonly config: AiPlatformConfigService,
    private readonly usage: PlatformAiUsageService,
    private readonly quota: AiQuotaService,
    private readonly prisma: PrismaService,
    private readonly audit: PlatformAuditService,
  ) {}

  getView() {
    return this.config.getAdminView()
  }

  providers() {
    return this.config.providersCatalog()
  }

  async update(
    actor: JwtPayloadUser,
    patch: Parameters<AiPlatformConfigService['updateSettings']>[1],
    reqMeta: ReturnType<typeof auditMetaFromRequest>,
  ) {
    this.config.requireSuperAdmin(Boolean(actor.isSuperAdmin))
    const before = await this.config.getAdminView()
    const after = await this.config.updateSettings(actor.sub, patch)
    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_AI_SETTINGS_UPDATED',
      targetType: 'AiPlatformSettings',
      targetId: 'default',
      metadata: {
        changedKeys: Object.keys(patch).filter(
          (k) => !['primaryApiKey', 'fallbackApiKey'].includes(k),
        ),
        primaryKeyRotated: Boolean(patch.primaryApiKey || patch.clearPrimaryApiKey),
        fallbackKeyRotated: Boolean(patch.fallbackApiKey || patch.clearFallbackApiKey),
        enabledBefore: before.enabled,
        enabledAfter: after.enabled,
      },
      ...reqMeta,
    })
    return after
  }

  async testConnection(actor: JwtPayloadUser, reqMeta: ReturnType<typeof auditMetaFromRequest>) {
    this.config.requireSuperAdmin(Boolean(actor.isSuperAdmin))
    const result = await this.config.testConnection(actor.sub)
    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_AI_CONNECTION_TESTED',
      targetType: 'AiPlatformSettings',
      targetId: 'default',
      metadata: { ok: result.ok, message: result.message },
      ...reqMeta,
    })
    return result
  }

  listModels(actor: JwtPayloadUser) {
    this.config.requireSuperAdmin(Boolean(actor.isSuperAdmin))
    return this.config.listModelsForPrimary()
  }

  async listTenantOverrides() {
    const [tenants, overrides, platform] = await Promise.all([
      this.prisma.tenant.findMany({
        select: { id: true, name: true, slug: true, aiPlan: true },
        orderBy: { name: 'asc' },
        take: 200,
      }),
      this.prisma.aiTenantOverride.findMany(),
      this.prisma.aiPlatformSettings.findUnique({ where: { id: 'default' } }),
    ])
    const planQuotas = mergePlanQuotas(platform?.planQuotaDefaults)
    const byTenant = new Map(overrides.map((o) => [o.tenantId, o]))
    return tenants.map((t) => {
      const o = byTenant.get(t.id)
      const planLimits = planQuotas[t.aiPlan] ?? AI_PLAN_QUOTAS[t.aiPlan]
      return {
        tenantId: t.id,
        name: t.name,
        slug: t.slug,
        plan: t.aiPlan,
        planLimits: {
          messages: planLimits.messages,
          tokens: planLimits.tokens,
          dailyTokensPerUser: planLimits.dailyTokensPerUser,
          label: planLimits.label,
        },
        override: o
          ? {
              enabled: o.enabled,
              monthlyMessageQuota: o.monthlyMessageQuota,
              monthlyTokenQuota: o.monthlyTokenQuota,
              dailyTokensPerUser: o.dailyTokensPerUser,
            }
          : null,
      }
    })
  }

  async upsertTenantOverride(
    actor: JwtPayloadUser,
    tenantId: string,
    body: {
      enabled?: boolean | null
      monthlyMessageQuota?: number | null
      monthlyTokenQuota?: number | null
      dailyTokensPerUser?: number | null
      aiPlan?: AiPlan
    },
    reqMeta: ReturnType<typeof auditMetaFromRequest>,
  ) {
    this.config.requireSuperAdmin(Boolean(actor.isSuperAdmin))
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } })
    if (!tenant) throw new NotFoundException('Tenant introuvable')

    if (body.aiPlan) {
      await this.prisma.tenant.update({
        where: { id: tenantId },
        data: { aiPlan: body.aiPlan },
      })
    }

    const data: Prisma.AiTenantOverrideUncheckedUpdateInput = {}
    if ('enabled' in body) data.enabled = body.enabled ?? null
    if ('monthlyMessageQuota' in body) data.monthlyMessageQuota = body.monthlyMessageQuota ?? null
    if ('monthlyTokenQuota' in body) data.monthlyTokenQuota = body.monthlyTokenQuota ?? null
    if ('dailyTokensPerUser' in body) data.dailyTokensPerUser = body.dailyTokensPerUser ?? null

    const hasOverrideFields =
      'enabled' in body ||
      'monthlyMessageQuota' in body ||
      'monthlyTokenQuota' in body ||
      'dailyTokensPerUser' in body

    if (hasOverrideFields) {
      await this.prisma.aiTenantOverride.upsert({
        where: { tenantId },
        create: {
          tenantId,
          enabled: body.enabled ?? null,
          monthlyMessageQuota: body.monthlyMessageQuota ?? null,
          monthlyTokenQuota: body.monthlyTokenQuota ?? null,
          dailyTokensPerUser: body.dailyTokensPerUser ?? null,
        },
        update: data,
      })
    }

    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_AI_TENANT_OVERRIDE_UPDATED',
      tenantId,
      targetType: 'AiTenantOverride',
      targetId: tenantId,
      metadata: body as Prisma.InputJsonValue,
      ...reqMeta,
    })

    return this.listTenantOverrides().then((rows) =>
      rows.find((r) => r.tenantId === tenantId),
    )
  }

  async updateQuotaDefaults(
    actor: JwtPayloadUser,
    body: {
      defaultDailyTokensPerUser?: number
      planQuotaDefaults?: Partial<
        Record<'FREE' | 'GROWTH' | 'SCALE', PlanQuotaPatch>
      >
    },
    reqMeta: ReturnType<typeof auditMetaFromRequest>,
  ) {
    this.config.requireSuperAdmin(Boolean(actor.isSuperAdmin))
    const after = await this.config.updateSettings(actor.sub, body)
    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_AI_QUOTA_DEFAULTS_UPDATED',
      targetType: 'AiPlatformSettings',
      targetId: 'default',
      metadata: body as Prisma.InputJsonValue,
      ...reqMeta,
    })
    return after.quotas
  }

  async tenantQuotaDetail(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, name: true, slug: true, aiPlan: true },
    })
    if (!tenant) throw new NotFoundException('Tenant introuvable')

    const [override, team, history, snap] = await Promise.all([
      this.prisma.aiTenantOverride.findUnique({ where: { tenantId } }),
      this.quota.teamUsage(tenantId),
      this.usage.tenantDailyHistory(tenantId, 30),
      this.quota.snapshot(tenantId),
    ])

    return {
      tenant,
      override: override
        ? {
            enabled: override.enabled,
            monthlyMessageQuota: override.monthlyMessageQuota,
            monthlyTokenQuota: override.monthlyTokenQuota,
            dailyTokensPerUser: override.dailyTokensPerUser,
          }
        : null,
      monthly: {
        messagesUsed: snap.messagesUsed,
        messagesLimit: snap.messagesLimit,
        tokensUsed: snap.tokensUsed,
        tokensLimit: snap.tokensLimit,
      },
      users: team.users,
      history,
      resetAt: nextTunisMidnight().toISOString(),
      dayKey: tunisDayKey(),
    }
  }

  async setUserDailyOverride(
    actor: JwtPayloadUser,
    tenantId: string,
    userId: string,
    dailyTokenQuota: number | null,
    reqMeta: ReturnType<typeof auditMetaFromRequest>,
  ) {
    this.config.requireSuperAdmin(Boolean(actor.isSuperAdmin))
    await this.requireTenantUser(tenantId, userId)
    await this.prisma.aiUserQuotaOverride.upsert({
      where: { tenantId_userId: { tenantId, userId } },
      create: {
        tenantId,
        userId,
        dailyTokenQuota,
      },
      update: { dailyTokenQuota },
    })
    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_AI_USER_DAILY_OVERRIDE',
      tenantId,
      targetType: 'AiUserQuotaOverride',
      targetId: userId,
      metadata: { dailyTokenQuota },
      ...reqMeta,
    })
    return this.tenantQuotaDetail(tenantId)
  }

  async unblockUserToday(
    actor: JwtPayloadUser,
    tenantId: string,
    userId: string,
    extraTokens: number,
    reqMeta: ReturnType<typeof auditMetaFromRequest>,
  ) {
    this.config.requireSuperAdmin(Boolean(actor.isSuperAdmin))
    await this.requireTenantUser(tenantId, userId)
    const dayKey = tunisDayKey()
    const amount = Math.max(1000, Math.floor(extraTokens))
    await this.prisma.aiUserQuotaOverride.upsert({
      where: { tenantId_userId: { tenantId, userId } },
      create: {
        tenantId,
        userId,
        oneOffExtraTokens: amount,
        oneOffDayKey: dayKey,
      },
      update: {
        oneOffExtraTokens: amount,
        oneOffDayKey: dayKey,
      },
    })
    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_AI_USER_UNBLOCK_TODAY',
      tenantId,
      targetType: 'AiUserQuotaOverride',
      targetId: userId,
      metadata: { extraTokens: amount, dayKey },
      ...reqMeta,
    })
    return this.tenantQuotaDetail(tenantId)
  }

  async bulkSetDailyLimit(
    actor: JwtPayloadUser,
    tenantId: string,
    dailyTokensPerUser: number,
    reqMeta: ReturnType<typeof auditMetaFromRequest>,
  ) {
    this.config.requireSuperAdmin(Boolean(actor.isSuperAdmin))
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } })
    if (!tenant) throw new NotFoundException('Tenant introuvable')
    const limit = Math.max(1000, Math.floor(dailyTokensPerUser))

    await this.prisma.aiTenantOverride.upsert({
      where: { tenantId },
      create: { tenantId, dailyTokensPerUser: limit },
      update: { dailyTokensPerUser: limit },
    })

    // Clear per-user overrides so the tenant bulk limit applies uniformly.
    await this.prisma.aiUserQuotaOverride.updateMany({
      where: { tenantId },
      data: { dailyTokenQuota: null },
    })

    await this.audit.record({
      actorUserId: actor.sub,
      action: 'PLATFORM_AI_BULK_DAILY_LIMIT',
      tenantId,
      targetType: 'AiTenantOverride',
      targetId: tenantId,
      metadata: { dailyTokensPerUser: limit },
      ...reqMeta,
    })
    return this.tenantQuotaDetail(tenantId)
  }

  usageDashboard() {
    return this.usage.summary()
  }

  private async requireTenantUser(tenantId: string, userId: string) {
    const m = await this.prisma.membership.findFirst({
      where: { tenantId, userId },
      select: { id: true },
    })
    if (!m) throw new NotFoundException('Utilisateur introuvable dans ce tenant')
  }
}

export type { AiProvider }
export function metaFromReq(req: Request) {
  return auditMetaFromRequest(req)
}
