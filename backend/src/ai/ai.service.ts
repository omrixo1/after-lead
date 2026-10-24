import {
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common'
import type { AiProvider } from '@prisma/client'

import {
  AiPlatformConfigService,
  type AiFeatureFlag,
} from './ai-platform-config.service'
import { composeSystemPrompt, type AiLocale } from './persona'
import { getProvider } from './providers/registry'
import type {
  ProviderCompleteArgs,
  ProviderMessage,
  ProviderResponse,
  ProviderToolDef,
} from './providers/types'

const DEFAULT_TIMEOUT_MS = 45_000

export type AiCompleteRequest = {
  tenantId: string
  feature: AiFeatureFlag
  locale: AiLocale
  /** Instructions feature uniquement — la persona est toujours préfixée. */
  featureInstructions: string
  userContext?: string
  /** Si fourni, remplace persona+feature (tests / chemins avancés). */
  systemOverride?: string
  messages: ProviderMessage[]
  tools?: ProviderToolDef[]
  signal?: AbortSignal
}

/**
 * Point d’entrée unique pour tous les appels IA After Lead.
 * Lit la config admin, applique la persona, timeouts / fallback.
 */
@Injectable()
export class AiService {
  constructor(private readonly platform: AiPlatformConfigService) {}

  composePrompt(args: {
    locale: AiLocale
    featureInstructions: string
    userContext?: string
  }) {
    return composeSystemPrompt(args)
  }

  async getStatus(tenantId?: string | null) {
    return this.platform.getPublicStatus(tenantId)
  }

  async complete(
    req: AiCompleteRequest,
  ): Promise<ProviderResponse & { provider: AiProvider }> {
    await this.platform.assertFeatureEnabled(req.tenantId, req.feature)
    const runtime = await this.platform.resolveRuntimeConfig({
      requireEnabled: true,
    })
    if (!runtime.primary) {
      throw new ServiceUnavailableException(
        'Assistant IA indisponible : aucun fournisseur configuré. Contactez l’administrateur After Lead.',
      )
    }

    const system =
      req.systemOverride ??
      composeSystemPrompt({
        locale: req.locale,
        featureInstructions: req.featureInstructions,
        userContext: req.userContext,
      })

    const base: Omit<ProviderCompleteArgs, 'apiKey' | 'model'> = {
      system,
      messages: req.messages,
      tools: req.tools ?? [],
      temperature: runtime.primary.temperature,
      maxOutputTokens: runtime.primary.maxOutputTokens,
      signal: req.signal,
    }

    try {
      return await this.callEndpoint(runtime.primary, base)
    } catch (primaryErr) {
      if (!runtime.fallback) throw this.toFrenchError(primaryErr)
      try {
        return await this.callEndpoint(runtime.fallback, {
          ...base,
          temperature: runtime.fallback.temperature,
          maxOutputTokens: runtime.fallback.maxOutputTokens,
        })
      } catch (fallbackErr) {
        throw this.toFrenchError(fallbackErr, primaryErr)
      }
    }
  }

  private async callEndpoint(
    endpoint: {
      provider: AiProvider
      apiKey: string
      model: string
      temperature: number
      maxOutputTokens: number
    },
    base: Omit<ProviderCompleteArgs, 'apiKey' | 'model'>,
  ): Promise<ProviderResponse & { provider: AiProvider }> {
    const adapter = getProvider(endpoint.provider)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS)
    const onAbort = () => controller.abort()
    base.signal?.addEventListener('abort', onAbort)
    try {
      const result = await adapter.complete({
        ...base,
        apiKey: endpoint.apiKey,
        model: endpoint.model,
        temperature: endpoint.temperature,
        maxOutputTokens: endpoint.maxOutputTokens,
        signal: controller.signal,
      })
      return { ...result, provider: endpoint.provider }
    } finally {
      clearTimeout(timer)
      base.signal?.removeEventListener('abort', onAbort)
    }
  }

  private toFrenchError(
    err: unknown,
    primaryErr?: unknown,
  ): ServiceUnavailableException {
    const msg = err instanceof Error ? err.message : 'erreur inconnue'
    const aborted =
      (err instanceof Error && err.name === 'AbortError') || /abort/i.test(msg)
    if (aborted) {
      return new ServiceUnavailableException(
        'L’assistant IA a mis trop de temps à répondre. Réessayez dans un instant.',
      )
    }
    const primaryMsg =
      primaryErr instanceof Error
        ? primaryErr.message
        : primaryErr
          ? String(primaryErr)
          : null
    return new ServiceUnavailableException(
      primaryMsg
        ? `Assistant IA indisponible (primaire et secours en échec). ${msg}`
        : `Assistant IA indisponible. ${msg}`,
    )
  }
}
