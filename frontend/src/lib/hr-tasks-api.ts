import { apiFetch } from '@/lib/api'

export type HrTaskRow = {
  id: string
  name: string
  priceTnd: number
}

export function listHrTasks(token: string, options?: { tenantId?: string }) {
  const q = new URLSearchParams()
  if (options?.tenantId) q.set('tenantId', options.tenantId)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<HrTaskRow[]>(`/hr-tasks${suffix}`, { token })
}

export function createHrTask(
  token: string,
  body: { name: string; priceTnd: number },
  options?: { tenantId?: string },
) {
  const q = new URLSearchParams()
  if (options?.tenantId) q.set('tenantId', options.tenantId)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<HrTaskRow>(`/hr-tasks${suffix}`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateHrTask(
  token: string,
  id: string,
  body: { name?: string; priceTnd?: number },
) {
  return apiFetch<HrTaskRow>(`/hr-tasks/${id}`, { method: 'PATCH', token, body: JSON.stringify(body) })
}

export function deleteHrTask(token: string, id: string) {
  return apiFetch<void>(`/hr-tasks/${id}`, { method: 'DELETE', token })
}
