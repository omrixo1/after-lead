import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { AiProvider, Prisma } from '@prisma/client'

import { CredentialsCryptoService } from '../apps/core/credentials-crypto'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { PrismaService } from '../prisma/prisma.service'
import {
  AI_DEFAULT_MODEL,
  AI_GLOBAL_DEFAULT_DAILY_TOKENS,
  AI_MAX_OUTPUT_TOKENS,
  AI_PLAN_QUOTAS,
  mergePlanQuotas,
  type PlanQuotaPatch,
} from './ai.constants'
import { getProvider, listProviders } from './providers/registry'

export type AiFeatureFlag = 'assistant' | 'builder' | 'insights'

export type AiPublicStatus = {
  enabled: boolean
  features: Record<AiFeatureFlag, boolean>
  comingSoonMessage: string
}

export type AiRuntimeEndpoint = {
  provider: AiProvider
  apiKey: string
  model: string
  temperature: number
  maxOutputTokens: number
}

export type AiRuntimeConfig = {
  enabled: boolean
  features: Record<AiFeatureFlag, boolean>
  primary: AiRuntimeEndpoint | null
  fallback: AiRuntimeEndpoint | null
}

const SINGLETON_ID = 'default'

export function maskApiKey(key: string | null | undefined): string | null {
  if (!key) return null
  const trimmed = key.trim()
  if (trimmed.length < 4) return '…****'
  return `…${trimmed.slice(-4)}`
}

@Injectable()
export class AiPlatformConfigService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CredentialsCryptoService,
    private readonly config: ConfigService,
    private readonly metaCache: TenantMetaCacheService,
  ) {}

  providersCatalog() {
    return listProviders()
  }

  async ensureRow() {
    return this.prisma.aiPlatformSettings.upsert({
      where: { id: SINGLETON_ID },
      create: {
        id: SINGLETON_ID,
        enabled: true,
        featureAssistant: true,
      },
      update: {},
    })
  }

  async getAdminView() {
    const row = await this.ensureRow()
    const planQuotas = mergePlanQuotas(row.planQuotaDefaults)
    return {
      enabled: row.enabled,
      features: {
        assistant: row.featureAssistant,
        builder: row.featureBuilder,
        insights: row.featureInsights,
      },
      primary: {
        provider: row.primaryProvider,
        apiKeyMasked: row.primaryApiKeyEnc
          ? maskApiKey(this.safeDecrypt(row.primaryApiKeyEnc))
          : this.envBootstrapKey()
            ? maskApiKey(this.envBootstrapKey())
            : null,
        hasApiKey: Boolean(row.primaryApiKeyEnc || this.envBootstrapKey()),
        usingEnvBootstrap: !row.primaryApiKeyEnc && Boolean(this.envBootstrapKey()),
        model: row.primaryModel || this.envBootstrapModel() || AI_DEFAULT_MODEL,
        temperature: row.temperature,
        maxOutputTokens: row.maxOutputTokens,
      },
      fallback: {
        provider: row.fallbackProvider,
        apiKeyMasked: row.fallbackApiKeyEnc
          ? maskApiKey(this.safeDecrypt(row.fallbackApiKeyEnc))
          : null,
        hasApiKey: Boolean(row.fallbackApiKeyEnc),
        model: row.fallbackModel,
      },
      lastTest: {
        at: row.lastTestAt,
        ok: row.lastTestOk,
        message: row.lastTestMessage,
        models: (row.lastTestModels as string[] | null) ?? null,
      },
      quotas: {
        defaultDailyTokensPerUser:
          row.defaultDailyTokensPerUser ?? AI_GLOBAL_DEFAULT_DAILY_TOKENS,
        plans: (['FREE', 'GROWTH', 'SCALE'] as const).map((plan) => ({
          plan,
          label: planQuotas[plan].label,
          dailyTokensPerUser: planQuotas[plan].dailyTokensPerUser,
          monthlyTokens: planQuotas[plan].tokens,
          monthlyMessages: planQuotas[plan].messages,
          codeDefaults: AI_PLAN_QUOTAS[plan],
        })),
      },
      updatedAt: row.updatedAt,
      providers: listProviders(),
    }
  }

  async updateSettings(
    actorUserId: string,
    patch: {
      enabled?: boolean
      featureAssistant?: boolean
      featureBuilder?: boolean
      featureInsights?: boolean
      primaryProvider?: AiProvider
      primaryApiKey?: string | null
      primaryModel?: string | null
      temperature?: number
      maxOutputTokens?: number
      fallbackProvider?: AiProvider | null
      fallbackApiKey?: string | null
      fallbackModel?: string | null
      clearPrimaryApiKey?: boolean
      clearFallbackApiKey?: boolean
      defaultDailyTokensPerUser?: number
      planQuotaDefaults?: Partial<
        Record<'FREE' | 'GROWTH' | 'SCALE', PlanQuotaPatch>
      >
    },
  ) {
    const data: Prisma.AiPlatformSettingsUpdateInput = {
      updatedByUserId: actorUserId,
    }
    if (patch.enabled !== undefined) data.enabled = patch.enabled
    if (patch.featureAssistant !== undefined) data.featureAssistant = patch.featureAssistant
    if (patch.featureBuilder !== undefined) data.featureBuilder = patch.featureBuilder
    if (patch.featureInsights !== undefined) data.featureInsights = patch.featureInsights
    if (patch.primaryProvider !== undefined) data.primaryProvider = patch.primaryProvider
    if (patch.primaryModel !== undefined) data.primaryModel = patch.primaryModel
    if (patch.temperature !== undefined) data.temperature = patch.temperature
    if (patch.maxOutputTokens !== undefined) data.maxOutputTokens = patch.maxOutputTokens
    if (patch.fallbackProvider !== undefined) data.fallbackProvider = patch.fallbackProvider
    if (patch.fallbackModel !== undefined) data.fallbackModel = patch.fallbackModel
    if (patch.defaultDailyTokensPerUser !== undefined) {
      data.defaultDailyTokensPerUser = Math.max(
        1000,
        Math.floor(patch.defaultDailyTokensPerUser),
      )
    }

    if (patch.planQuotaDefaults) {
      const row = await this.ensureRow()
      const current =
        (row.planQuotaDefaults as Record<string, PlanQuotaPatch> | null) ?? {}
      const merged: Record<string, PlanQuotaPatch> = { ...current }
      for (const plan of ['FREE', 'GROWTH', 'SCALE'] as const) {
        const p = patch.planQuotaDefaults[plan]
        if (!p) continue
        merged[plan] = { ...(merged[plan] ?? {}), ...p }
      }
      data.planQuotaDefaults = merged
    }

    if (patch.clearPrimaryApiKey) data.primaryApiKeyEnc = null
    else if (typeof patch.primaryApiKey === 'string' && patch.primaryApiKey.trim()) {
      data.primaryApiKeyEnc = this.crypto.encryptUtf8(patch.primaryApiKey.trim())
    }

    if (patch.clearFallbackApiKey) data.fallbackApiKeyEnc = null
    else if (typeof patch.fallbackApiKey === 'string' && patch.fallbackApiKey.trim()) {
      data.fallbackApiKeyEnc = this.crypto.encryptUtf8(patch.fallbackApiKey.trim())
    }

    await this.ensureRow()
    await this.prisma.aiPlatformSettings.update({
      where: { id: SINGLETON_ID },
      data,
    })
    this.metaCache.invalidatePrefix('aiStatus:')
    return this.getAdminView()
  }

  async testConnection(actorUserId: string) {
    void actorUserId
    const runtime = await this.resolveRuntimeConfig({ requireEnabled: false })
    if (!runtime.primary) {
      throw new ServiceUnavailableException(
        'Aucune clé API configurée (ni en console, ni via bootstrap env).',
      )
    }
    const adapter = getProvider(runtime.primary.provider)
    const result = await adapter.testConnection(runtime.primary.apiKey)
    await this.prisma.aiPlatformSettings.update({
      where: { id: SINGLETON_ID },
      data: {
        lastTestAt: new Date(),
        lastTestOk: result.ok,
        lastTestMessage: result.message.slice(0, 500),
        lastTestModels: result.models.slice(0, 100),
      },
    })
    return { ...result, testedAt: new Date().toISOString() }
  }

  async listModelsForPrimary() {
    const runtime = await this.resolveRuntimeConfig({ requireEnabled: false })
    if (!runtime.primary) {
      return { models: listProviders().find((p) => p.id === 'ANTHROPIC')?.defaultModels ?? [] }
    }
    const adapter = getProvider(runtime.primary.provider)
    try {
      const models = await adapter.listModels(runtime.primary.apiKey)
      return { models, provider: runtime.primary.provider }
    } catch {
      return { models: adapter.defaultModels, provider: runtime.primary.provider }
    }
  }

  /** Statut public marchand (sans secrets). Cached 60s; 1 SQL on miss. */
  async getPublicStatus(tenantId?: string | null): Promise<AiPublicStatus> {
    const cacheKey = TenantMetaCacheService.aiStatusKey(tenantId)
    const hit = this.metaCache.get<AiPublicStatus>(cacheKey)
    if (hit) return hit

    const comingSoonMessage =
      'L’assistant IA After Lead sera bientôt disponible. Revenez plus tard ou contactez le support.'

    type Row = {
      enabled: boolean
      featureAssistant: boolean
      featureBuilder: boolean
      featureInsights: boolean
      tenantOverride: boolean | null
    }
    const rows = tenantId
      ? await this.prisma.$queryRaw<Row[]>`
          SELECT s.enabled, s."featureAssistant", s."featureBuilder", s."featureInsights",
                 o.enabled AS "tenantOverride"
          FROM "AiPlatformSettings" s
          LEFT JOIN "AiTenantOverride" o ON o."tenantId" = ${tenantId}
          WHERE s.id = ${SINGLETON_ID}
          LIMIT 1`
      : await this.prisma.$queryRaw<Row[]>`
          SELECT s.enabled, s."featureAssistant", s."featureBuilder", s."featureInsights",
                 NULL::boolean AS "tenantOverride"
          FROM "AiPlatformSettings" s
          WHERE s.id = ${SINGLETON_ID}
          LIMIT 1`

    let row = rows[0]
    if (!row) {
      const created = await this.ensureRow()
      row = {
        enabled: created.enabled,
        featureAssistant: created.featureAssistant,
        featureBuilder: created.featureBuilder,
        featureInsights: created.featureInsights,
        tenantOverride: null,
      }
    }

    let enabled = row.enabled
    if (row.tenantOverride === false) enabled = false
    if (row.tenantOverride === true && row.enabled) enabled = true

    const status: AiPublicStatus = {
      enabled,
      features: {
        assistant: enabled && row.featureAssistant,
        builder: enabled && row.featureBuilder,
        insights: enabled && row.featureInsights,
      },
      comingSoonMessage,
    }
    this.metaCache.set(cacheKey, status)
    return status
  }

  async assertFeatureEnabled(tenantId: string, feature: AiFeatureFlag) {
    const status = await this.getPublicStatus(tenantId)
    if (!status.enabled || !status.features[feature]) {
      throw new ServiceUnavailableException(status.comingSoonMessage)
    }
  }

  async resolveRuntimeConfig(opts?: {
    requireEnabled?: boolean
  }): Promise<AiRuntimeConfig> {
    const row = await this.ensureRow()
    const features = {
      assistant: row.featureAssistant,
      builder: row.featureBuilder,
      insights: row.featureInsights,
    }
    if (opts?.requireEnabled !== false && !row.enabled) {
      return { enabled: false, features, primary: null, fallback: null }
    }

    const primaryKey =
      (row.primaryApiKeyEnc ? this.safeDecrypt(row.primaryApiKeyEnc) : null) ||
      this.envBootstrapKey()
    const primaryModel =
      row.primaryModel?.trim() ||
      this.envBootstrapModel() ||
      AI_DEFAULT_MODEL

    const primary: AiRuntimeEndpoint | null = primaryKey
      ? {
          provider: row.primaryProvider,
          apiKey: primaryKey,
          model: primaryModel,
          temperature: row.temperature,
          maxOutputTokens: row.maxOutputTokens || AI_MAX_OUTPUT_TOKENS,
        }
      : null

    const fallbackKey = row.fallbackApiKeyEnc
      ? this.safeDecrypt(row.fallbackApiKeyEnc)
      : null
    const fallback: AiRuntimeEndpoint | null =
      row.fallbackProvider && fallbackKey && row.fallbackModel
        ? {
            provider: row.fallbackProvider,
            apiKey: fallbackKey,
            model: row.fallbackModel,
            temperature: row.temperature,
            maxOutputTokens: row.maxOutputTokens || AI_MAX_OUTPUT_TOKENS,
          }
        : null

    return {
      enabled: row.enabled,
      features,
      primary,
      fallback,
    }
  }

  requireSuperAdmin(isSuperAdmin: boolean) {
    if (!isSuperAdmin) {
      throw new ForbiddenException(
        'Seuls les SUPER_ADMIN peuvent gérer les clés et le fournisseur IA.',
      )
    }
  }

  private envBootstrapKey(): string | null {
    return this.config.get<string>('ANTHROPIC_API_KEY')?.trim() || null
  }

  private envBootstrapModel(): string | null {
    return this.config.get<string>('ANTHROPIC_MODEL')?.trim() || null
  }

  private safeDecrypt(enc: string): string | null {
    try {
      return this.crypto.decryptUtf8(enc)
    } catch {
      return null
    }
  }
}
