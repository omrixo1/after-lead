import type { AiProvider } from '@prisma/client'

import {
  estimateTokens,
  type AiProviderAdapter,
  type ProviderCompleteArgs,
  type ProviderResponse,
  type ProviderTestResult,
} from './types'

const DEFAULT_MODELS = [
  'claude-sonnet-4-5',
  'claude-opus-4-5',
  'claude-haiku-4-5',
  'claude-3-5-haiku-latest',
  'claude-3-5-sonnet-latest',
]

export class AnthropicProvider implements AiProviderAdapter {
  readonly id = 'ANTHROPIC' as AiProvider
  readonly label = 'Anthropic'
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
        message: e instanceof Error ? e.message : 'Échec de connexion Anthropic',
        models: [],
      }
    }
  }

  async listModels(apiKey: string, signal?: AbortSignal): Promise<string[]> {
    const res = await fetch('https://api.anthropic.com/v1/models?limit=50', {
      method: 'GET',
      signal,
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
    })
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } }
      // Ping minimal si /models indisponible
      if (res.status === 404 || res.status === 403) {
        await this.ping(apiKey, signal)
        return [...DEFAULT_MODELS]
      }
      throw new Error(body.error?.message || `Anthropic HTTP ${res.status}`)
    }
    const body = (await res.json()) as { data?: Array<{ id: string }> }
    const ids = (body.data ?? []).map((m) => m.id).filter(Boolean)
    return ids.length ? ids : [...DEFAULT_MODELS]
  }

  private async ping(apiKey: string, signal?: AbortSignal) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: DEFAULT_MODELS[0],
        max_tokens: 8,
        messages: [{ role: 'user', content: 'ping' }],
      }),
    })
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } }
      throw new Error(body.error?.message || `Anthropic HTTP ${res.status}`)
    }
  }

  async complete(args: ProviderCompleteArgs): Promise<ProviderResponse> {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: args.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': args.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: args.model,
        max_tokens: args.maxOutputTokens,
        temperature: args.temperature,
        system: args.system,
        messages: args.messages,
        tools: args.tools.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: t.input_schema,
        })),
      }),
    })
    const body = (await res.json()) as ProviderResponse & {
      error?: { message?: string }
      usage?: { input_tokens?: number; output_tokens?: number }
    }
    if (!res.ok) {
      throw new Error(body.error?.message || `Anthropic HTTP ${res.status}`)
    }
    return {
      id: body.id,
      model: body.model || args.model,
      stop_reason: body.stop_reason ?? null,
      content: body.content ?? [],
      usage: {
        input_tokens:
          body.usage?.input_tokens ?? estimateTokens(JSON.stringify(args.messages)),
        output_tokens: body.usage?.output_tokens ?? 0,
      },
    }
  }
}
