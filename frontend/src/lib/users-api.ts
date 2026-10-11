import type { AssignedShopifyStoreRef, AuthUser } from '@/auth/types'
import { apiFetch } from '@/lib/api'

export type AdminUserRow = AuthUser & {
  createdAt: string
  createdBy: { id: string; email: string; fullName: string | null } | null
  /** Présent pour les admins gérés par la liste RH (hors cache obsolète). */
  assignedShopifyStores?: AssignedShopifyStoreRef[]
}

export function listAdmins(token: string) {
  return apiFetch<AdminUserRow[]>('/users', { token })
}

export function createAdmin(
  token: string,
  body: {
    email: string
    password?: string
    /** Si false, création sans connexion ERP (pas de mot de passe utilisateur). */
    dashboardAccess?: boolean
    fullName?: string
    phone?: string
    salaryTnd?: number
    salaryPaymentType?: 'monthly' | 'weekly' | 'per_task'
    roleIds?: string[]
    moduleAccess?: string[]
    shopifyStoreIds: string[]
  },
) {
  return apiFetch<AuthUser>('/users/admins', {
    method: 'POST',
    body: JSON.stringify(body),
    token,
  })
}

export function updateAdmin(
  token: string,
  id: string,
  body: {
    email?: string
    fullName?: string
    phone?: string
    password?: string
    salaryTnd?: number | null
    salaryPaymentType?: 'monthly' | 'weekly' | 'per_task' | null
    roleIds?: string[]
    moduleAccess?: string[]
    shopifyStoreIds?: string[]
  },
) {
  return apiFetch<AuthUser>(`/users/admins/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
    token,
  })
}

export function deleteAdmin(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/users/admins/${id}`, {
    method: 'DELETE',
    token,
  })
}
