import { apiFetch } from '@/lib/api'
import type { AdminOverview } from '@/lib/auth'

export function getAdminOverview(token: string) {
  return apiFetch<AdminOverview>('/admin/overview', { token })
}
