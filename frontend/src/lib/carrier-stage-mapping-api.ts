import { apiFetch } from '@/lib/api'
import type { OrderStatusApi } from '@/lib/orders-api'

export type CarrierStageMapping = {
  id: string
  accountId: string | null
  globalStatus: OrderStatusApi
  rawStatus: string | null
  stageId: string
}

export function fetchCarrierStageMappings(token: string) {
  return apiFetch<{ items: CarrierStageMapping[]; statuses: OrderStatusApi[] }>(
    '/fulfillment/carrier-stage-mappings',
    { token },
  )
}

export function putCarrierStageMapping(
  token: string,
  body: {
    accountId: string | null
    globalStatus: OrderStatusApi
    rawStatus?: string | null
    stageId: string | null
  },
) {
  return apiFetch('/fulfillment/carrier-stage-mappings', {
    token,
    method: 'PUT',
    body: JSON.stringify(body),
  })
}
