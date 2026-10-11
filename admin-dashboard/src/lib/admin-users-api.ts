import { apiFetch } from '@/lib/api'
import type { PlatformUser, PlatformUserWalletDetail, TenantWalletTransaction } from '@/lib/auth'

export function listPlatformUsers(token: string) {
  return apiFetch<PlatformUser[]>('/admin/users', { token })
}

export function updatePlatformUser(
  token: string,
  id: string,
  body: {
    email?: string
    fullName?: string
    isSuperAdmin?: boolean
    password?: string
  },
) {
  return apiFetch<PlatformUser>(`/admin/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    token,
  })
}

export function deletePlatformUser(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/admin/users/${id}`, {
    method: 'DELETE',
    token,
  })
}

export function revokePlatformUserSessions(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/admin/users/${id}/revoke-sessions`, {
    method: 'POST',
    token,
  })
}

export function getPlatformUserWallet(token: string, id: string) {
  return apiFetch<PlatformUserWalletDetail>(`/admin/users/${id}/wallet`, { token })
}

export function adjustPlatformUserWallet(
  token: string,
  id: string,
  body: {
    direction: 'CREDIT' | 'DEBIT'
    amountTnd: number
    note?: string
  },
) {
  return apiFetch<TenantWalletTransaction>(`/admin/users/${id}/wallet/transactions`, {
    method: 'POST',
    body: JSON.stringify(body),
    token,
  })
}
