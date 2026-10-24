import type { AiProvider } from '@prisma/client'

import { completeOpenAiCompatible } from './openai-compatible'
import type {
  AiProviderAdapter,
  ProviderCompleteArgs,
  ProviderResponse,
  ProviderTestResult,
} from './types'

const DEFAULT_MODELS = [
  'mistral-small-latest',
  'mistral-medium-latest',
  'mistral-large-latest',
  'pixtral-large-latest',
]

export class MistralProvider implements AiProviderAdapter {
  readonly id = 'MISTRAL' as AiProvider
  readonly label = 'Mistral'
  readonly defaultModels = DEFAULT_MODELS

  async testConnection(apiKey: string, signal?: AbortSignal): Promise<ProviderTestResult> {
    try {
      const models = await this.listModels(apiKey, signal)
      return {
        ok: true,
        message: `Connexion OK — ${models.length} modèle(s) disponibles.`,
        models,
      }
    } catch (e) {
      return {
        ok: false,
        message: e instanceof Error ? e.message : 'Échec de connexion Mistral',
        models: [],
      }
    }
  }

  async listModels(apiKey: string, signal?: AbortSignal): Promise<string[]> {
    const res = await fetch('https://api.mistral.ai/v1/models', {
      method: 'GET',
      signal,
      headers: { authorization: `Bearer ${apiKey}` },
    })
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as {
        error?: { message?: string } | string
      }
      const msg =
        typeof body.error === 'string'
          ? body.error
          : body.error?.message || `Mistral HTTP ${res.status}`
      throw new Error(msg)
    }
    const body = (await res.json()) as { data?: Array<{ id: string }> }
    const ids = (body.data ?? []).map((m) => m.id).filter(Boolean)
    return ids.length ? ids : [...DEFAULT_MODELS]
  }

  complete(args: ProviderCompleteArgs): Promise<ProviderResponse> {
    return completeOpenAiCompatible(
      'https://api.mistral.ai/v1/chat/completions',
      args,
      { maxTokensField: 'max_tokens' },
    )
  }
}
