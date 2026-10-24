import { Injectable } from '@nestjs/common'

import { assistantFeatureInstructions } from './ai-prompt'
import { AiService } from './ai.service'
import type {
  ProviderMessage,
  ProviderResponse,
  ProviderToolDef,
} from './providers/types'

export type AnthropicMessage = ProviderMessage
export type LlmToolDef = ProviderToolDef
export type LlmResponse = ProviderResponse

/** Adaptateur chat → AiService (persona + config admin + fallback). */
@Injectable()
export class AiLlmClient {
  constructor(private readonly ai: AiService) {}

  lastModel = 'unknown'
  lastProvider: string | null = null

  get model(): string {
    return this.lastModel
  }

  async complete(args: {
    tenantId: string
    locale: 'fr' | 'en' | 'ar'
    firstName: string
    role: string
    pagePath?: string
    scopeSummary?: string
    messages: AnthropicMessage[]
    tools: LlmToolDef[]
    signal?: AbortSignal
  }): Promise<LlmResponse> {
    const userContext = [
      `User first name: ${args.firstName}. Role: ${args.role}.`,
      args.pagePath ? `Current page path: ${args.pagePath}.` : '',
    ]
      .filter(Boolean)
      .join('\n')

    const response = await this.ai.complete({
      tenantId: args.tenantId,
      feature: 'assistant',
      locale: args.locale,
      featureInstructions: assistantFeatureInstructions(args.scopeSummary),
      userContext,
      messages: args.messages,
      tools: args.tools,
      signal: args.signal,
    })
    this.lastModel = response.model
    this.lastProvider = response.provider
    return response
  }
}
