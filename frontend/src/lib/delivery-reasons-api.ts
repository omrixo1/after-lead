import { apiFetch } from '@/lib/api'

export type DeliveryFailureReason = {
  id: string
  tenantId: string
  label: string
  createdById: string | null
  createdAt: string
  updatedAt: string
}

export function listDeliveryReasons(token: string) {
  return apiFetch<DeliveryFailureReason[]>('/delivery-reasons', { token })
}

export function createDeliveryReason(token: string, label: string) {
  return apiFetch<DeliveryFailureReason>('/delivery-reasons', {
    method: 'POST',
    token,
    body: JSON.stringify({ label }),
  })
}

export function updateDeliveryReason(token: string, id: string, label: string) {
  return apiFetch<DeliveryFailureReason>(`/delivery-reasons/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ label }),
  })
}

export function deleteDeliveryReason(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/delivery-reasons/${id}`, {
    method: 'DELETE',
    token,
  })
}
