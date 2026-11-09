import { apiFetch } from '@/lib/api'

export type AiProviderId = 'ANTHROPIC' | 'OPENAI' | 'GOOGLE' | 'MISTRAL'

export type AiPlanQuotaRow = {
  plan: string
  label: string
  dailyTokensPerUser: number
  monthlyTokens: number
  monthlyMessages: number
}

export type AiQuotasView = {
  defaultDailyTokensPerUser: number
  plans: AiPlanQuotaRow[]
}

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
  quotas?: AiQuotasView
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
  planQuotas: Record<
    string,
    { messages: number; tokens: number; dailyTokensPerUser: number; label: string }
  >
}

export type AiTenantRow = {
  tenantId: string
  name: string
  slug: string | null
  plan: string
  planLimits: {
    messages: number
    tokens: number
    dailyTokensPerUser: number
    label: string
  }
  override: {
    enabled: boolean | null
    monthlyMessageQuota: number | null
    monthlyTokenQuota: number | null
    dailyTokensPerUser: number | null
  } | null
}

export type AiTenantQuotaDetail = {
  tenant: { id: string; name: string; slug: string; aiPlan: string }
  override: {
    enabled: boolean | null
    monthlyMessageQuota: number | null
    monthlyTokenQuota: number | null
    dailyTokensPerUser: number | null
  } | null
  monthly: {
    messagesUsed: number
    messagesLimit: number
    tokensUsed: number
    tokensLimit: number
  }
  users: Array<{
    userId: string
    email: string
    fullName: string | null
    role: string
    dailyTokensUsed: number
    dailyTokensLimit: number
    dailyPercent: number
    dailySource: string
    hasUserOverride: boolean
    alertLevel: 'ok' | 'warn' | 'exceeded'
  }>
  history: Array<{ day: string; tokens: number; messages: number }>
  resetAt: string
  dayKey: string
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

export function getAiQuotas(token: string) {
  return apiFetch<AiQuotasView>('/platform/ai/quotas', { token })
}

export function updateAiQuotas(token: string, body: Record<string, unknown>) {
  return apiFetch<AiQuotasView>('/platform/ai/quotas', {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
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

export function getAiTenantDetail(token: string, tenantId: string) {
  return apiFetch<AiTenantQuotaDetail>(`/platform/ai/tenants/${tenantId}/detail`, {
    token,
  })
}

export function setAiUserDailyOverride(
  token: string,
  tenantId: string,
  userId: string,
  dailyTokenQuota: number | null,
) {
  return apiFetch<AiTenantQuotaDetail>(
    `/platform/ai/tenants/${tenantId}/users/${userId}`,
    {
      token,
      method: 'PATCH',
      body: JSON.stringify({ dailyTokenQuota }),
    },
  )
}

export function unblockAiUserToday(
  token: string,
  tenantId: string,
  userId: string,
  extraTokens?: number,
) {
  return apiFetch<AiTenantQuotaDetail>(
    `/platform/ai/tenants/${tenantId}/users/${userId}/unblock-today`,
    {
      token,
      method: 'POST',
      body: JSON.stringify({ extraTokens: extraTokens ?? 50_000 }),
    },
  )
}

export function bulkAiDailyLimit(
  token: string,
  tenantId: string,
  dailyTokensPerUser: number,
) {
  return apiFetch<AiTenantQuotaDetail>(
    `/platform/ai/tenants/${tenantId}/bulk-daily`,
    {
      token,
      method: 'POST',
      body: JSON.stringify({ dailyTokensPerUser }),
    },
  )
}

export type AiIntentAdminRow = {
  id: string
  category: string
  type: 'static' | 'data'
  scope: string
  roles: string[]
  enabled: boolean
  patterns: Record<string, string[]>
  answer?: Record<string, string>
  template?: Record<string, string>
  stats: {
    hits: number
    denied: number
    thumbsUp: number
    thumbsDown: number
  }
}

export type AiIntentsAdminView = {
  version: string
  matchThreshold: number
  fallbackRate: number
  intents: AiIntentAdminRow[]
}

export type AiUnmatchedRow = {
  id: string
  normalized: string
  sampleText: string
  hitCount: number
  locale: string | null
  lastSeenAt: string
}

export function listAiIntents(token: string) {
  return apiFetch<AiIntentsAdminView>('/platform/ai/intents', { token })
}

export function listAiUnmatched(token: string, limit = 40) {
  return apiFetch<AiUnmatchedRow[]>(
    `/platform/ai/intents/unmatched?limit=${limit}`,
    { token },
  )
}

export function patchAiIntent(
  token: string,
  intentId: string,
  body: {
    enabled?: boolean
    patterns?: Record<string, string[]>
    answer?: Record<string, string>
    template?: Record<string, string>
  },
) {
  return apiFetch(`/platform/ai/intents/${encodeURIComponent(intentId)}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export type AiErrorEventRow = {
  id: string
  requestId: string
  tenantId: string | null
  userId: string | null
  feature: string
  code: string
  message: string
  details: string | null
  createdAt: string
}

export function listAiErrors(
  token: string,
  opts?: { limit?: number; code?: string; tenantId?: string; sinceHours?: number },
) {
  const qs = new URLSearchParams()
  if (opts?.limit) qs.set('limit', String(opts.limit))
  if (opts?.code) qs.set('code', opts.code)
  if (opts?.tenantId) qs.set('tenantId', opts.tenantId)
  if (opts?.sinceHours) qs.set('sinceHours', String(opts.sinceHours))
  const suffix = qs.toString() ? `?${qs}` : ''
  return apiFetch<AiErrorEventRow[]>(`/platform/ai/errors${suffix}`, { token })
}
