import { apiFetch } from '@/lib/api'

export type UpsellEarningRole = 'AGENT' | 'OWNER' | 'TENANT_ADMIN'

export type UpsellPointsMethod = 'AMOUNT' | 'QUANTITY'

export type QuantityLevelPoint = { units: number; points: number }

export type QuantityProductOverride = {
  productId: string
  levels: QuantityLevelPoint[]
  /** Points per unit above the highest defined level. Null → last step. */
  extraUnitPoints?: number | null
  /** UI-only display title */
  title?: string
  imageUrl?: string | null
}

export type UpsellRules = {
  id: string
  enabled: boolean
  method: UpsellPointsMethod
  pointsPerTndAdded: number
  quantityLevelPoints: QuantityLevelPoint[]
  /** Points per unit above the highest defined default level. Null → last step. */
  extraUnitPoints?: number | null
  quantityProductOverrides: QuantityProductOverride[]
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
  method?: UpsellPointsMethod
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

export type UpsellLedgerAjout = {
  kind: string
  method: 'AMOUNT' | 'QUANTITY' | null
  beforeQty: number | null
  afterQty: number | null
  productTitle: string | null
  addedValueTnd: number
  fixed: boolean
}

export type UpsellMeHistory = {
  from: string
  to: string
  tndPerPoint: number
  convertedValidatedTnd: number
  kpis: {
    validatedPoints: number
    pendingPoints: number
    cancelledPoints: number
    ordersWithAdd: number
    confirmedOrders: number
    addRate: number
  }
  rules: {
    enabled: boolean
    method: UpsellPointsMethod
    pointsPerTndAdded: number
    quantityLevelPoints: QuantityLevelPoint[]
    extraUnitPoints: number | null
    quantitySteps: Array<{ from: number; to: number | null; points: number }>
    hasProductOverrides: boolean
    fixedPointsQuantityUpsell: number
    fixedPointsCrossSell: number
    fixedPointsUpgrade: number
    productBonuses: Array<{
      productId?: string
      variantId?: string
      sku?: string
      points: number
      title: string | null
    }>
    tndPerPoint: number
    validateOn: 'DELIVERED' | 'COD_COLLECTED'
  }
  rows: Array<{
    id: string
    orderId: string
    externalNumber: string | null
    orderStatus: string
    kind: string
    addedValueTnd: number
    points: number
    status: string
    createdAt: string
    validatedAt: string | null
    ajout: UpsellLedgerAjout
  }>
}

export function fetchMyUpsellHistory(
  token: string,
  params: { from: string; to: string; status?: string },
) {
  const qs = new URLSearchParams({ from: params.from, to: params.to })
  if (params.status && params.status !== 'ALL') qs.set('status', params.status)
  return apiFetch<UpsellMeHistory>(`/confirmation/upsell-points/me?${qs}`, { token })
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
  kind?: string
  replaceLine?: boolean
  priority?: number
  sourceVariantId?: string | null
  variant: {
    id: string
    title: string
    variantTitle?: string | null
    productId?: string
    unitPrice: number
    imageUrl: string | null
  } | null
}

export type UpsellSuggestion = {
  id: string
  kind: string
  offerId: string | null
  replaceLine: boolean
  sourceVariantId: string | null
  offerVariantId: string
  label: string | null
  deltaPrice: number | null
  unitPrice: number | null
  priority: number
  variant?: UpsellOffer['variant']
  sourceProductTitle?: string | null
}

export function fetchUpsellOffers(token: string, productIds: string[]) {
  const qs = new URLSearchParams({ productIds: productIds.join(',') })
  return apiFetch<UpsellOffer[]>(`/confirmation/upsell-points/offers?${qs}`, { token })
}

export function fetchUpsellSuggestions(token: string, orderId: string) {
  const qs = new URLSearchParams({ orderId })
  return apiFetch<{ items: UpsellSuggestion[] }>(
    `/confirmation/upsell-points/suggestions?${qs}`,
    { token },
  )
}

export function recordUpsellOfferEvent(
  token: string,
  body: {
    orderId: string
    outcome: 'PROPOSED' | 'ACCEPTED' | 'REFUSED'
    kind?: string
    offerId?: string | null
    sourceVariantId?: string | null
    resultVariantId?: string | null
    priceBefore?: number | null
    priceAfter?: number | null
  },
) {
  return apiFetch('/confirmation/upsell-points/events', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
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
    kind?: string
    replaceLine?: boolean
    priority?: number
    sourceVariantId?: string | null
  },
) {
  return apiFetch<UpsellOffer>('/confirmation/upsell-points/offers', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export type UpsellOfferAnalytics = {
  events: Array<{
    agentUserId: string
    kind: string
    outcome: string
    _count: { _all: number }
  }>
  packs: Array<{
    id: string
    title: string
    price: number
    margin: number
    prepackFree: number
    buildable?: number
    soldQty?: number
    soldTnd?: number
  }>
}

export function fetchUpsellOfferAnalytics(token: string) {
  return apiFetch<UpsellOfferAnalytics>('/confirmation/upsell-points/analytics', { token })
}
