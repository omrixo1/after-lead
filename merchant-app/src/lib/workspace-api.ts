import { apiFetch } from '@/lib/api'
import type { LoginResponse, MembershipRole } from '@/auth/types'

export type WorkspaceRow = {
  tenantId: string
  name: string
  slug: string
  logo: string | null
  /** Connected Shopify shop domain (e.g. vea.myshopify.com), if any. */
  shopDomain?: string | null
  role: MembershipRole
  active: boolean
}

export type WorkspacesResponse = {
  activeTenantId: string | null
  workspaces: WorkspaceRow[]
}

export function fetchWorkspaces(token: string) {
  return apiFetch<WorkspacesResponse>('/auth/workspaces', { token })
}

export function switchWorkspace(token: string, tenantId: string) {
  return apiFetch<LoginResponse>('/auth/switch-workspace', {
    method: 'POST',
    token,
    body: JSON.stringify({ tenantId }),
  })
}

export function createWorkspace(token: string, body: { name: string; logo?: string | null }) {
  return apiFetch<LoginResponse>('/auth/workspaces', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}
