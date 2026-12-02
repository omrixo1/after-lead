import { apiFetch } from '@/lib/api'

export type TariffZone = {
  id?: string
  governorate: string
  delegation: string | null
  deliveryFee: number
}

export type TariffVersion = {
  id: string
  validFrom: string
  baseDeliveryFee: number
  returnFeeSameAsDelivery: boolean
  returnFee: number | null
  relanceFreeCount: number
  relanceFee: number
  zones: TariffZone[]
}

export type ShippingTariff = {
  id: string
  carrierAccountId: string | null
  fulfillmentAccountId: string | null
  scopeKey: string | null
  current: TariffVersion | null
  versions: TariffVersion[]
}

export type CarrierEstimate = {
  carrierAccountId: string
  deliveryFee: number
  tariffVersionId: string
}

export function fetchShippingTariff(
  token: string,
  scope: {
    carrierAccountId?: string
    fulfillmentAccountId?: string
    scopeKey?: string
  },
) {
  const q = new URLSearchParams()
  if (scope.carrierAccountId) q.set('carrierAccountId', scope.carrierAccountId)
  else if (scope.fulfillmentAccountId) q.set('fulfillmentAccountId', scope.fulfillmentAccountId)
  else q.set('scopeKey', scope.scopeKey ?? 'internal')
  return apiFetch<ShippingTariff>(`/shipping/tariffs?${q}`, { token })
}

export function publishShippingTariff(
  token: string,
  body: {
    carrierAccountId?: string | null
    fulfillmentAccountId?: string | null
    scopeKey?: string | null
    validFrom?: string
    baseDeliveryFee: number
    returnFeeSameAsDelivery: boolean
    returnFee?: number | null
    relanceFreeCount: number
    relanceFee: number
    zones?: Array<{ governorate: string; delegation?: string | null; deliveryFee: number }>
  },
) {
  return apiFetch<ShippingTariff>('/shipping/tariffs', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function fetchCarrierEstimates(
  token: string,
  opts: { governorate?: string | null; delegation?: string | null; carrierAccountIds?: string[] },
) {
  const q = new URLSearchParams()
  if (opts.governorate) q.set('governorate', opts.governorate)
  if (opts.delegation) q.set('delegation', opts.delegation)
  if (opts.carrierAccountIds?.length) q.set('carrierAccountIds', opts.carrierAccountIds.join(','))
  return apiFetch<{ items: CarrierEstimate[] }>(`/shipping/tariffs/estimates?${q}`, { token })
}

export type ManualFeeDefault = { fee: number; source: 'store' | 'livreur' | 'workspace'; livreur: string | null }

/** Delivery fee to prefill on a manual order (store fee → livreur tariff for the zone → workspace default). */
export function fetchManualFeeDefault(
  token: string,
  opts: { boutiqueId?: string | null; governorate?: string | null; delegation?: string | null },
) {
  const q = new URLSearchParams()
  if (opts.boutiqueId) q.set('boutiqueId', opts.boutiqueId)
  if (opts.governorate) q.set('governorate', opts.governorate)
  if (opts.delegation) q.set('delegation', opts.delegation)
  return apiFetch<ManualFeeDefault>(`/shipping/tariffs/default-fee?${q}`, { token })
}

export function fetchCostDiscrepancies(token: string) {
  return apiFetch<{
    items: Array<{
      orderId: string
      externalNumber: string | null
      governorate: string | null
      discrepancyAmount: number | null
    }>
    suggestions: Array<{ governorate: string; suggestion: string; count: number }>
  }>('/shipping/costs/discrepancies', { token })
}

export function patchOrderShippingCosts(
  token: string,
  orderId: string,
  body: {
    deliveryFee?: number | null
    returnFee?: number | null
    relanceFees?: number | null
    otherFees?: number | null
  },
) {
  return apiFetch(`/shipping/orders/${orderId}/costs`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}
