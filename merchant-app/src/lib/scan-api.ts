import { apiFetch } from '@/lib/api'
import { getApiFetchBase } from '@/lib/api-base'
import type { ApiMessageParams } from '@afterlead/shared'

import type { OrderStatusApi } from '@/lib/orders-api'

export type ScanContext = 'pack' | 'manifest' | 'returns' | 'courier' | 'default'

export type ScanResolveResult = {
  kind: 'order' | 'manifest' | 'lot' | 'not_found' | 'forbidden' | 'cancelled' | 'revoked' | 'label_stale'
  lotId?: string
  lotRef?: string
  orderId?: string
  manifestId?: string
  status?: OrderStatusApi
  externalNumber?: string | null
  customerName?: string
  message?: string
  messageCode?: string
  messageParams?: ApiMessageParams
  suggestedAction?:
    | 'open_drawer'
    | 'pack'
    | 'ship_print'
    | 'add_to_manifest'
    | 'return_receive'
    | 'courier_delivery'
    | 'cancelled_block'
}

export function resolveScan(
  token: string,
  body: { raw: string; context?: ScanContext; manifestId?: string },
) {
  return apiFetch<ScanResolveResult>('/scan/resolve', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function peekScanToken(token: string) {
  return apiFetch<{
    kind: string
    needsAuth: boolean
    message?: string
    orderId?: string
  }>(`/scan/peek/${encodeURIComponent(token)}`)
}

export function issueCourierLink(
  token: string,
  manifestId: string,
  courierUserId?: string,
) {
  return apiFetch<{ token: string; url: string }>(
    `/shipping/manifests/${manifestId}/courier-link`,
    {
      token,
      method: 'POST',
      body: JSON.stringify({ courierUserId }),
    },
  )
}

export type CourierManifestView = {
  id: string
  code: string
  status: string
  carrier: string | null
  items: Array<{
    orderId: string
    ref: string | null
    status: string
    cancelled: boolean
    customerName: string
    phone: string
    city: string
    gov: string | null
    address: string
    total: number
    currency: string
    isCod: boolean
    trackingNumber: string | null
  }>
}

export async function fetchCourierManifest(accessToken: string) {
  const base = getApiFetchBase()
  const res = await fetch(`${base}/courier/m/${encodeURIComponent(accessToken)}`)
  if (!res.ok) throw new Error(await res.text())
  return (await res.json()) as CourierManifestView
}

export async function fetchCourierOrder(accessToken: string, orderId: string) {
  const base = getApiFetchBase()
  const res = await fetch(
    `${base}/courier/m/${encodeURIComponent(accessToken)}/orders/${orderId}`,
  )
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<{
    cancelled: boolean
    message?: string
    order: CourierManifestView['items'][number] & { id?: string }
    manifestId: string
    code: string
  }>
}

export async function postCourierOutcome(
  accessToken: string,
  orderId: string,
  body: {
    outcome: 'delivered' | 'failed' | 'postponed'
    amount?: number
    reason?: string
    callbackAt?: string
  },
) {
  const base = getApiFetchBase()
  const res = await fetch(
    `${base}/courier/m/${encodeURIComponent(accessToken)}/orders/${orderId}/outcome`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  )
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<{ ok: boolean; status: string }>
}

export function addManifestItem(token: string, manifestId: string, orderId: string) {
  return apiFetch(`/shipping/manifests/${manifestId}/items`, {
    token,
    method: 'POST',
    body: JSON.stringify({ orderId }),
  })
}
