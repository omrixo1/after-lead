import type { AiPlan } from '@prisma/client'

export const AI_FEATURE_ASSISTANT = 'assistant.chat'
export const AI_MAX_OUTPUT_TOKENS = 2048
export const AI_MAX_HISTORY_MESSAGES = 24
export const AI_DEFAULT_MODEL = 'claude-sonnet-4-5'

/** Quotas mensuels par plan (messages utilisateur + tokens in+out). */
export const AI_PLAN_QUOTAS: Record<
  AiPlan,
  { messages: number; tokens: number; label: string }
> = {
  FREE: { messages: 100, tokens: 200_000, label: 'Free' },
  GROWTH: { messages: 1_000, tokens: 2_000_000, label: 'Growth' },
  SCALE: { messages: 10_000, tokens: 20_000_000, label: 'Scale' },
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

export function monthWindow(now = new Date()): { from: Date; to: Date } {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  return { from, to }
}
