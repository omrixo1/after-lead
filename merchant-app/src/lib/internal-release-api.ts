import { apiFetch } from '@/lib/api'
import { getApiFetchBase } from '@/lib/api-base'
import { getStoredToken } from '@/auth/token-storage'

export type InternalReleaseStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'HANDED_OVER'
  | 'SIGNED'
  | 'RETURNED'
  | 'OVERDUE'
  | 'CANCELLED'

export type InternalRelease = {
  id: string
  number: string
  status: InternalReleaseStatus
  beneficiaryType: 'UGC' | 'AGENCY' | 'STAFF' | 'SAMPLE' | 'OTHER'
  beneficiaryName: string
  beneficiaryPhone: string
  organisation: string | null
  requestedByUserId: string
  reason: string
  campaign: string | null
  handoverMode: 'PICKUP' | 'CARRIER'
  kind: 'GIFT' | 'LOAN'
  returnDueAt: string | null
  note: string | null
  warehouseId: string
  warehouse: { id: string; name: string }
  carrierAccountId: string | null
  shippingGov: string | null
  shippingCity: string | null
  shippingAddress: string | null
  deliveryCost: number
  unsigned: boolean
  signedAt: string | null
  createdAt: string
  lines: Array<{ id: string; variantId: string; quantity: number; title: string; sku: string | null }>
}

export type InternalReleaseWrite = {
  beneficiaryType: string
  beneficiaryName: string
  beneficiaryPhone: string
  organisation?: string
  requestedByUserId?: string
  reason: string
  campaign?: string
  handoverMode: string
  kind: string
  returnDueAt?: string
  note?: string
  warehouseId?: string
  carrierAccountId?: string
  shippingGov?: string
  shippingCity?: string
  shippingAddress?: string
  deliveryCost?: number
  lines: Array<{ variantId: string; quantity: number }>
  submit?: boolean
}

export function fetchInternalReleases(
  token: string,
  query: { status?: string; unsigned?: boolean; unsignedOverdue?: boolean; q?: string },
) {
  const params = new URLSearchParams()
  if (query.status) params.set('status', query.status)
  if (query.unsigned) params.set('unsigned', '1')
  if (query.unsignedOverdue) params.set('unsignedOverdue', '1')
  if (query.q) params.set('q', query.q)
  const qs = params.toString()
  return apiFetch<{ items: InternalRelease[] }>(`/inventory/internal-releases${qs ? `?${qs}` : ''}`, { token })
}

export function fetchInternalReleaseMembers(token: string) {
  return apiFetch<{ items: Array<{ userId: string; name: string }> }>('/inventory/internal-releases/members', { token })
}

export function createInternalRelease(token: string, body: InternalReleaseWrite) {
  return apiFetch<InternalRelease>('/inventory/internal-releases', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function postInternalRelease(token: string, id: string, action: string, body?: unknown) {
  return apiFetch<InternalRelease>(`/inventory/internal-releases/${encodeURIComponent(id)}/${action}`, {
    token,
    method: 'POST',
    body: JSON.stringify(body ?? {}),
  })
}

export async function downloadInternalReleasePdf(token: string, id: string, number: string) {
  const auth = getStoredToken() ?? token
  const res = await fetch(`${getApiFetchBase()}/inventory/internal-releases/${encodeURIComponent(id)}/pdf`, {
    headers: { Authorization: `Bearer ${auth}` },
  })
  if (!res.ok) throw new Error('pdf')
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${number}.pdf`
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
