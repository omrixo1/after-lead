import { Injectable, ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import {
  AI_DEFAULT_MODEL,
  AI_MAX_OUTPUT_TOKENS,
  estimateTokens,
} from './ai.constants'

/** Messages au format API Anthropic Messages. */
export type AnthropicMessage = {
  role: 'user' | 'assistant'
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
        | { type: 'tool_result'; tool_use_id: string; content: string }
      >
}

export type LlmToolDef = {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

export type LlmResponse = {
  id: string
  model: string
  stop_reason: string | null
  content: Array<
    | { type: 'text'; text: string }
    | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  >
  usage: { input_tokens: number; output_tokens: number }
}

@Injectable()
export class AiLlmClient {
  constructor(private readonly config: ConfigService) {}

  get model(): string {
    return this.config.get<string>('ANTHROPIC_MODEL')?.trim() || AI_DEFAULT_MODEL
  }

  private apiKey(): string {
    const key = this.config.get<string>('ANTHROPIC_API_KEY')?.trim()
    if (!key) {
      throw new ServiceUnavailableException(
        'Assistant IA indisponible (clé serveur manquante).',
      )
    }
    return key
  }

  async complete(args: {
    system: string
    messages: AnthropicMessage[]
    tools: LlmToolDef[]
    signal?: AbortSignal
  }): Promise<LlmResponse> {
    const key = this.apiKey()
    const model = this.model
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: args.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: AI_MAX_OUTPUT_TOKENS,
        system: args.system,
        messages: args.messages,
        tools: args.tools.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: t.input_schema,
        })),
      }),
    })
    const body = (await res.json()) as LlmResponse & {
      error?: { message?: string }
      usage?: { input_tokens?: number; output_tokens?: number }
    }
    if (!res.ok) {
      throw new ServiceUnavailableException(
        body.error?.message || `LLM error ${res.status}`,
      )
    }
    return {
      id: body.id,
      model: body.model || model,
      stop_reason: body.stop_reason ?? null,
      content: body.content ?? [],
      usage: {
        input_tokens:
          body.usage?.input_tokens ??
          estimateTokens(JSON.stringify(args.messages)),
        output_tokens: body.usage?.output_tokens ?? 0,
      },
    }
  }
}
