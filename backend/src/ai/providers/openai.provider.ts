import type { AiProvider } from '@prisma/client'

import { completeOpenAiCompatible } from './openai-compatible'
import type {
  AiProviderAdapter,
  ProviderCompleteArgs,
  ProviderResponse,
  ProviderTestResult,
} from './types'

const DEFAULT_MODELS = [
  'gpt-4.1',
  'gpt-4.1-mini',
  'gpt-4o',
  'gpt-4o-mini',
  'o4-mini',
]

export class OpenAiProvider implements AiProviderAdapter {
  readonly id = 'OPENAI' as AiProvider
  readonly label = 'OpenAI'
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
        message: e instanceof Error ? e.message : 'Échec de connexion OpenAI',
        models: [],
      }
    }
  }

  async listModels(apiKey: string, signal?: AbortSignal): Promise<string[]> {
    const res = await fetch('https://api.openai.com/v1/models', {
      method: 'GET',
      signal,
      headers: { authorization: `Bearer ${apiKey}` },
    })
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as {
        error?: { message?: string }
      }
      throw new Error(body.error?.message || `OpenAI HTTP ${res.status}`)
    }
    const body = (await res.json()) as { data?: Array<{ id: string }> }
    const ids = (body.data ?? [])
      .map((m) => m.id)
      .filter((id) => /^(gpt-|o\d)/i.test(id))
      .sort()
    return ids.length ? ids : [...DEFAULT_MODELS]
  }

  complete(args: ProviderCompleteArgs): Promise<ProviderResponse> {
    return completeOpenAiCompatible(
      'https://api.openai.com/v1/chat/completions',
      args,
      { maxTokensField: 'max_completion_tokens' },
    )
  }
}
