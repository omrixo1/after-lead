import { apiFetch } from '@/lib/api'

export type RoleOption = {
  id: string
  slug: string
  name: string
  description: string | null
  hrDefaultPaymentType?: string | null
}

export function listRoles(token: string, options?: { tenantId?: string }) {
  const q = new URLSearchParams()
  if (options?.tenantId) q.set('tenantId', options.tenantId)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<RoleOption[]>(`/roles${suffix}`, { token })
}

export function createRole(token: string, body: { name: string; description?: string }) {
  return apiFetch<RoleOption>('/roles', { method: 'POST', token, body: JSON.stringify(body) })
}

export function updateRole(
  token: string,
  id: string,
  body: { name?: string; description?: string | null; hrDefaultPaymentType?: string | null },
) {
  return apiFetch<RoleOption>(`/roles/${id}`, { method: 'PATCH', token, body: JSON.stringify(body) })
}

export function deleteRole(token: string, id: string) {
  return apiFetch<void>(`/roles/${id}`, { method: 'DELETE', token })
}
