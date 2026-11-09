import { apiFetch } from '@/lib/api'

export type UpsellEarningRole = 'AGENT' | 'OWNER' | 'TENANT_ADMIN'

export type UpsellRules = {
  id: string
  enabled: boolean
  pointsPerTndAdded: number
  fixedPointsQuantityUpsell: number
  fixedPointsCrossSell: number
  fixedPointsUpgrade: number
  productBonuses: Array<{
    productId?: string
    variantId?: string
    sku?: string
    points: number
  }>
  dailyCap: number | null
  monthlyCap: number | null
  tndPerPoint: number
  /** Livrée (défaut) ou Encaissement reçu — jamais à la confirmation. */
  validateOn: 'DELIVERED' | 'COD_COLLECTED'
  earningRoles: UpsellEarningRole[]
  allowManagerAdjust: boolean
  validFrom: string
}

export type UpsellPreview = {
  totalPoints: number
  pendingValueTnd: number
  capped: boolean
  enabled?: boolean
  lines: Array<{
    kind: string
    addedValueTnd: number
    points: number
  }>
}

export type UpsellSummary = {
  validatedPoints: number
  pendingPoints: number
  rank: number | null
  totalAgents: number
  monthValidated: number
}

export function fetchUpsellRules(token: string) {
  return apiFetch<{ active: UpsellRules; history: UpsellRules[] }>(
    '/confirmation/upsell-points/rules',
    { token },
  )
}

export function publishUpsellRules(token: string, body: Partial<UpsellRules>) {
  return apiFetch<UpsellRules>('/confirmation/upsell-points/rules', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function fetchUpsellPreview(token: string, orderId: string) {
  return apiFetch<UpsellPreview>(`/confirmation/upsell-points/preview/${orderId}`, {
    token,
  })
}

export function fetchUpsellSummary(token: string) {
  return apiFetch<UpsellSummary>('/confirmation/upsell-points/me/summary', { token })
}

export function fetchMyUpsellHistory(token: string) {
  return apiFetch<{
    usage: UpsellSummary
    rank: { rank: number | null; totalAgents: number; monthValidated: number }
    tndPerPoint: number
    convertedValidatedTnd: number
    rows: Array<{
      id: string
      orderId: string
      externalNumber: string | null
      kind: string
      addedValueTnd: number
      points: number
      status: string
      createdAt: string
    }>
  }>('/confirmation/upsell-points/me', { token })
}

export function fetchUpsellLeaderboard(token: string) {
  return apiFetch<
    Array<{
      rank: number
      agentUserId: string
      name: string
      points: number
      addedValueTnd: number
      offerAcceptRate: number | null
      upsoldReturnRate: number | null
    }>
  >('/confirmation/upsell-points/leaderboard', { token })
}

export type UpsellOffer = {
  id: string
  sourceProductId: string
  sourceProductTitle?: string | null
  offerVariantId: string
  label: string | null
  sortOrder?: number
  active?: boolean
  variant: {
    id: string
    title: string
    variantTitle: string | null
    productId: string
    unitPrice: number
    imageUrl: string | null
  } | null
}

export function fetchUpsellOffers(token: string, productIds: string[]) {
  const qs = new URLSearchParams({ productIds: productIds.join(',') })
  return apiFetch<UpsellOffer[]>(`/confirmation/upsell-points/offers?${qs}`, { token })
}

export function fetchAllUpsellOffers(token: string) {
  return apiFetch<UpsellOffer[]>('/confirmation/upsell-points/offers?all=1', { token })
}

export function upsertUpsellOffer(
  token: string,
  body: {
    sourceProductId: string
    offerVariantId: string
    label?: string | null
    sortOrder?: number
    active?: boolean
  },
) {
  return apiFetch<UpsellOffer>('/confirmation/upsell-points/offers', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}
