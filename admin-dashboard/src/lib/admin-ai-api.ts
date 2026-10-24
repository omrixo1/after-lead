import { apiFetch } from '@/lib/api'

export type AiProviderId = 'ANTHROPIC' | 'OPENAI' | 'GOOGLE' | 'MISTRAL'

export type AiSettingsView = {
  enabled: boolean
  features: { assistant: boolean; builder: boolean; insights: boolean }
  primary: {
    provider: AiProviderId
    apiKeyMasked: string | null
    hasApiKey: boolean
    usingEnvBootstrap: boolean
    model: string
    temperature: number
    maxOutputTokens: number
  }
  fallback: {
    provider: AiProviderId | null
    apiKeyMasked: string | null
    hasApiKey: boolean
    model: string | null
  }
  lastTest: {
    at: string | null
    ok: boolean | null
    message: string | null
    models: string[] | null
  }
  updatedAt: string
  providers: Array<{ id: AiProviderId; label: string; defaultModels: string[] }>
}

export type AiUsageDashboard = {
  period: { from: string; to: string }
  totals: {
    messages: number
    inputTokens: number
    outputTokens: number
    estimatedCostUsd: number
  }
  byFeature: Array<{
    feature: string
    messages: number
    tokens: number
    estimatedCostUsd: number
  }>
  tenants: Array<{
    tenantId: string
    name: string
    slug: string | null
    plan: string
    messages: number
    messagesLimit: number
    tokens: number
    tokensLimit: number
    estimatedCostUsd: number
    alertLevel: 'ok' | 'warn' | 'exceeded'
  }>
  alerts: Array<{ tenantId: string; name: string; alertLevel: string }>
  planQuotas: Record<string, { messages: number; tokens: number; label: string }>
}

export type AiTenantRow = {
  tenantId: string
  name: string
  slug: string | null
  plan: string
  planLimits: { messages: number; tokens: number; label: string }
  override: {
    enabled: boolean | null
    monthlyMessageQuota: number | null
    monthlyTokenQuota: number | null
  } | null
}

export function getAiSettings(token: string) {
  return apiFetch<AiSettingsView>('/platform/ai/settings', { token })
}

export function updateAiSettings(
  token: string,
  body: Record<string, unknown>,
) {
  return apiFetch<AiSettingsView>('/platform/ai/settings', {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function testAiConnection(token: string) {
  return apiFetch<{ ok: boolean; message: string; models: string[]; testedAt: string }>(
    '/platform/ai/settings/test',
    { token, method: 'POST', body: JSON.stringify({}) },
  )
}

export function getAiModels(token: string) {
  return apiFetch<{ models: string[]; provider?: string }>(
    '/platform/ai/settings/models',
    { token },
  )
}

export function getAiUsage(token: string) {
  return apiFetch<AiUsageDashboard>('/platform/ai/usage', { token })
}

export function listAiTenants(token: string) {
  return apiFetch<AiTenantRow[]>('/platform/ai/tenants', { token })
}

export function updateAiTenant(
  token: string,
  tenantId: string,
  body: Record<string, unknown>,
) {
  return apiFetch<AiTenantRow>(`/platform/ai/tenants/${tenantId}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}
