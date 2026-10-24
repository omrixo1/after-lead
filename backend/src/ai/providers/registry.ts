import type { AiProvider } from '@prisma/client'

import { AnthropicProvider } from './anthropic.provider'
import { GoogleProvider } from './google.provider'
import { MistralProvider } from './mistral.provider'
import { OpenAiProvider } from './openai.provider'
import type { AiProviderAdapter } from './types'

const adapters: AiProviderAdapter[] = [
  new AnthropicProvider(),
  new OpenAiProvider(),
  new GoogleProvider(),
  new MistralProvider(),
]

const byId = new Map(adapters.map((a) => [a.id, a]))

export function listProviders(): Array<{ id: AiProvider; label: string; defaultModels: string[] }> {
  return adapters.map((a) => ({
    id: a.id,
    label: a.label,
    defaultModels: a.defaultModels,
  }))
}

export function getProvider(id: AiProvider): AiProviderAdapter {
  const a = byId.get(id)
  if (!a) throw new Error(`Fournisseur IA inconnu: ${id}`)
  return a
}
