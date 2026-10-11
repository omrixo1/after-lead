import { apiFetch } from '@/lib/api'

export type MetaIntegrationStatus =
  | 'PENDING'
  | 'CONNECTED'
  | 'ERROR'
  | 'DISCONNECTED'
  | 'TOKEN_EXPIRED'

export type MetaIntegrationStatusDto = {
  status: MetaIntegrationStatus
  metaUserId: string | null
  metaUserName: string | null
  adAccountId: string | null
  adAccountName: string | null
  adAccountCurrency: string | null
  businessId: string | null
  businessName: string | null
  tokenExpiresAt: string | null
  lastSyncAt: string | null
  errorMessage: string | null
}

export type MetaAdAccount = {
  id: string
  name: string
  currency: string
  accountStatus: number
  businessId: string | null
  businessName: string | null
}

export type MetaMetricsSummary = {
  totalSpend: number
  totalSpendUsd?: number
  totalSpendTnd?: number
  totalImpressions: number
  totalClicks: number
  totalPurchases: number
  cpm: number
  cpc: number
  ctr: number
  currency: string
  accountCurrency?: string
  cached?: boolean
  lastSyncAt?: string | null
  hasData?: boolean
}

export type MetaCampaignMetrics = {
  campaignId: string
  campaignName: string
  spend: number
  impressions: number
  clicks: number
  cpm: number
  cpc: number
  ctr: number
  purchases: number
  costPerPurchase: number
}

export type MetaCrossReferenceRow = {
  campaignId: string
  campaignName: string
  metaSpend: number
  metaSpendUsd?: number
  metaSpendTnd?: number
  metaPurchases: number
  metaRoas: number
  erpOrders: number
  erpConfirmed: number
  erpRevenue: number
  erpRevenueUsd?: number
  erpRevenueTnd?: number
  realROAS: number
  realROASUsd?: number
  realROASTnd?: number
  costPerConfirmedOrder: number
  costPerConfirmedOrderUsd?: number
  costPerConfirmedOrderTnd?: number
  roasVsBreakeven: number
}

export type MetaManualSyncResult = {
  rowsUpserted: number
  lastSyncAt: string
}

function tenantQuery(tenantId?: string) {
  return tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
}

export function getMetaAuthUrl(token: string, tenantId?: string) {
  return apiFetch<{ url: string }>(`/meta/auth-url${tenantQuery(tenantId)}`, { token })
}

export function getMetaStatus(token: string, tenantId?: string) {
  return apiFetch<MetaIntegrationStatusDto | null>(`/meta/status${tenantQuery(tenantId)}`, { token })
}

export function getMetaAdAccounts(token: string, tenantId?: string) {
  return apiFetch<MetaAdAccount[]>(`/meta/ad-accounts${tenantQuery(tenantId)}`, { token })
}

export function selectMetaAdAccount(
  token: string,
  body: {
    adAccountId: string
    adAccountName: string
    adAccountCurrency?: string
    businessId?: string
    businessName?: string
  },
  tenantId?: string,
) {
  return apiFetch<MetaIntegrationStatusDto>(`/meta/select-account${tenantQuery(tenantId)}`, {
    token,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function refreshMetaToken(token: string, tenantId?: string) {
  return apiFetch<MetaIntegrationStatusDto>(`/meta/refresh-token${tenantQuery(tenantId)}`, {
    token,
    method: 'POST',
  })
}

export function disconnectMeta(token: string, tenantId?: string) {
  return apiFetch<MetaIntegrationStatusDto>(`/meta/disconnect${tenantQuery(tenantId)}`, {
    token,
    method: 'DELETE',
  })
}

export function getMetaMetricsSummary(
  token: string,
  from: string,
  to: string,
  tenantId?: string,
  reportingCurrency?: 'USD' | 'TND',
) {
  const q = new URLSearchParams({ from, to })
  if (tenantId) q.set('tenantId', tenantId)
  if (reportingCurrency) q.set('reportingCurrency', reportingCurrency)
  return apiFetch<MetaMetricsSummary>(`/meta/metrics/summary?${q.toString()}`, { token })
}

export type MetaCampaignFilterOption = {
  campaignId: string
  campaignName: string
  totalSpend: number
  level: 'CAMPAIGN'
}

export function getMetaCampaignsForFilter(
  token: string,
  from: string,
  to: string,
  tenantId?: string,
  reportingCurrency?: 'USD' | 'TND',
) {
  const q = new URLSearchParams({ from, to })
  if (tenantId) q.set('tenantId', tenantId)
  if (reportingCurrency) q.set('reportingCurrency', reportingCurrency)
  return apiFetch<MetaCampaignFilterOption[]>(`/meta/campaigns?${q.toString()}`, { token })
}

export function getMetaMetricsCampaigns(
  token: string,
  from: string,
  to: string,
  tenantId?: string,
) {
  const q = new URLSearchParams({ from, to })
  if (tenantId) q.set('tenantId', tenantId)
  return apiFetch<MetaCampaignMetrics[]>(`/meta/metrics/campaigns?${q.toString()}`, { token })
}

export function getMetaMetricsCrossReference(
  token: string,
  from: string,
  to: string,
  tenantId?: string,
) {
  const q = new URLSearchParams({ from, to })
  if (tenantId) q.set('tenantId', tenantId)
  return apiFetch<MetaCrossReferenceRow[]>(
    `/meta/metrics/cross-reference?${q.toString()}`,
    { token },
  )
}

export function triggerMetaManualSync(token: string, tenantId?: string) {
  return apiFetch<MetaManualSyncResult>(`/meta/sync/manual${tenantQuery(tenantId)}`, {
    token,
    method: 'POST',
  })
}

export function isMetaFullyConnected(status: MetaIntegrationStatusDto | null | undefined): boolean {
  return status?.status === 'CONNECTED' && Boolean(status.adAccountId?.trim())
}

export function isMetaOAuthConnected(status: MetaIntegrationStatusDto | null | undefined): boolean {
  if (!status) return false
  return status.status === 'CONNECTED' || status.status === 'TOKEN_EXPIRED'
}
