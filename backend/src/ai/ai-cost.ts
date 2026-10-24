import type { AiProvider } from '@prisma/client'

/** Coûts estimés USD / 1M tokens (ordre de grandeur admin). */
const RATES: Record<string, { in: number; out: number }> = {
  'claude-sonnet': { in: 3, out: 15 },
  'claude-opus': { in: 15, out: 75 },
  'claude-haiku': { in: 0.8, out: 4 },
  'gpt-4.1-mini': { in: 0.4, out: 1.6 },
  'gpt-4.1': { in: 2, out: 8 },
  'gpt-4o-mini': { in: 0.15, out: 0.6 },
  'gpt-4o': { in: 2.5, out: 10 },
  'o4-mini': { in: 1.1, out: 4.4 },
  'gemini-2.0-flash': { in: 0.1, out: 0.4 },
  'gemini-1.5-pro': { in: 1.25, out: 5 },
  'gemini-1.5-flash': { in: 0.075, out: 0.3 },
  'mistral-small': { in: 0.1, out: 0.3 },
  'mistral-medium': { in: 0.4, out: 2 },
  'mistral-large': { in: 2, out: 6 },
  default: { in: 2, out: 8 },
}

function rateForModel(model: string) {
  const m = model.toLowerCase()
  for (const [key, rate] of Object.entries(RATES)) {
    if (key !== 'default' && m.includes(key)) return rate
  }
  return RATES.default
}

export function estimateCostUsd(args: {
  provider?: AiProvider | string | null
  model: string
  inputTokens: number
  outputTokens: number
}): number {
  void args.provider
  const rate = rateForModel(args.model)
  const usd =
    (args.inputTokens / 1_000_000) * rate.in +
    (args.outputTokens / 1_000_000) * rate.out
  return Math.round(usd * 1_000_000) / 1_000_000
}
