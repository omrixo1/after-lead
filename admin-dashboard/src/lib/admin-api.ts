import { apiFetch } from '@/lib/api'
import type { AdminOverview } from '@/lib/auth'

export function getAdminOverview(token: string) {
  return apiFetch<AdminOverview>('/admin/overview', { token })
}

export type PlatformAiUsage = {
  period: { from: string; to: string }
  totals: { messages: number; inputTokens: number; outputTokens: number }
  tenants: Array<{
    tenantId: string
    name: string
    slug: string | null
    plan: string
    messages: number
    messagesLimit: number
    tokens: number
    tokensLimit: number
  }>
}

export function getPlatformAiUsage(token: string) {
  return apiFetch<PlatformAiUsage>('/platform/ai-usage', { token })
}
