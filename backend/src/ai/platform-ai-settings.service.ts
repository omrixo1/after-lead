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
import { AI_PLAN_QUOTAS } from './ai.constants'
import { PlatformAiUsageService } from './platform-ai-usage.service'

@Injectable()
export class PlatformAiSettingsService {
  constructor(
    private readonly config: AiPlatformConfigService,
    private readonly usage: PlatformAiUsageService,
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
    const [tenants, overrides] = await Promise.all([
      this.prisma.tenant.findMany({
        select: { id: true, name: true, slug: true, aiPlan: true },
        orderBy: { name: 'asc' },
        take: 200,
      }),
      this.prisma.aiTenantOverride.findMany(),
    ])
    const byTenant = new Map(overrides.map((o) => [o.tenantId, o]))
    return tenants.map((t) => {
      const o = byTenant.get(t.id)
      const planLimits = AI_PLAN_QUOTAS[t.aiPlan]
      return {
        tenantId: t.id,
        name: t.name,
        slug: t.slug,
        plan: t.aiPlan,
        planLimits,
        override: o
          ? {
              enabled: o.enabled,
              monthlyMessageQuota: o.monthlyMessageQuota,
              monthlyTokenQuota: o.monthlyTokenQuota,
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

    const hasOverrideFields =
      'enabled' in body || 'monthlyMessageQuota' in body || 'monthlyTokenQuota' in body

    if (hasOverrideFields) {
      await this.prisma.aiTenantOverride.upsert({
        where: { tenantId },
        create: {
          tenantId,
          enabled: body.enabled ?? null,
          monthlyMessageQuota: body.monthlyMessageQuota ?? null,
          monthlyTokenQuota: body.monthlyTokenQuota ?? null,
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

  usageDashboard() {
    return this.usage.summary()
  }
}

export type { AiProvider }
export function metaFromReq(req: Request) {
  return auditMetaFromRequest(req)
}
