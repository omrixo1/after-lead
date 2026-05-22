import { apiFetch } from '@/lib/api'

export type FinanceSummaryResponse = {
  period: { from: string; to: string }
  revenueScope?: 'all' | 'cod'
  grossRevenueTnd: number
  netRevenueTnd: number
  codPendingTnd: number
  returnsMonthTnd: number
  damagedReturnsCostTnd: number
  netMarginEstimateTnd: number
  marginPercent: number
  codPipeline: Array<{ status: string; count: number; sumTotalTnd: number }>
  costs: {
    fulfillmentCenter: {
      ordersInScope: number
      handlingTnd: number
      packagingTnd: number
      deliveryTnd: number
      returnsTnd: number
      storageUnits: number
      storageTnd: number
      subtotalTnd: number
    }
    logistics: {
      shippedOrders: number
      returns: number
      deliveryCostTnd: number
      returnCostTnd: number
      subtotalTnd: number
    }
    cogsTnd: number
    damagedReturnsCostTnd: number
    staffTnd: number
    procurementTnd: number
    metaAdsTnd: number | null
    totalTnd: number
  }
  topProducts: Array<{ name: string; revenueTnd: number }>
}

export type FinanceOrderRow = {
  id: string
  date: string
  orderNumber: string
  customerName: string | null
  amountTnd: number
  currency: string
  status: string
  isCod: boolean
  source: string
}

export type FinanceOrdersResponse = {
  items: FinanceOrderRow[]
  total: number
  page: number
  limit: number
}

export function getFinanceSummary(
  token: string,
  params?: {
    channelIntegrationId?: string
    from?: string
    to?: string
    codOnly?: boolean
  },
) {
  const q = new URLSearchParams()
  if (params?.channelIntegrationId) q.set('channelIntegrationId', params.channelIntegrationId)
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  if (params?.codOnly) q.set('codOnly', '1')
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<FinanceSummaryResponse>(`/finance/summary${suffix}`, { token })
}

export function getFinanceOrders(
  token: string,
  params?: {
    channelIntegrationId?: string
    from?: string
    to?: string
    status?: string
    isCod?: boolean
    page?: number
    limit?: number
  },
) {
  const q = new URLSearchParams()
  if (params?.channelIntegrationId) q.set('channelIntegrationId', params.channelIntegrationId)
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  if (params?.status) q.set('status', params.status)
  if (params?.isCod === true) q.set('isCod', 'true')
  if (params?.isCod === false) q.set('isCod', 'false')
  if (params?.page != null) q.set('page', String(params.page))
  if (params?.limit != null) q.set('limit', String(params.limit))
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<FinanceOrdersResponse>(`/finance/orders${suffix}`, { token })
}
