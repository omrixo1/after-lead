import type { AiProvider } from '@prisma/client'

export type ProviderMessage = {
  role: 'user' | 'assistant'
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
        | { type: 'tool_result'; tool_use_id: string; content: string }
      >
}

export type ProviderToolDef = {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

export type ProviderCompleteArgs = {
  apiKey: string
  model: string
  system: string
  messages: ProviderMessage[]
  tools: ProviderToolDef[]
  temperature: number
  maxOutputTokens: number
  signal?: AbortSignal
}

export type ProviderResponse = {
  id: string
  model: string
  stop_reason: string | null
  content: Array<
    | { type: 'text'; text: string }
    | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  >
  usage: { input_tokens: number; output_tokens: number }
}

export type ProviderTestResult = {
  ok: boolean
  message: string
  models: string[]
}

export interface AiProviderAdapter {
  readonly id: AiProvider
  readonly label: string
  /** Modèles connus si l’API models échoue. */
  readonly defaultModels: string[]
  testConnection(apiKey: string, signal?: AbortSignal): Promise<ProviderTestResult>
  listModels(apiKey: string, signal?: AbortSignal): Promise<string[]>
  complete(args: ProviderCompleteArgs): Promise<ProviderResponse>
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}
