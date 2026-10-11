import { apiFetch } from '@/lib/api'

export type AuditLogRow = {
  id: string
  userId: string | null
  userEmail: string | null
  /** Nom affiché (profil utilisateur), renseigné côté API à partir de `User.fullName`. */
  userFullName?: string | null
  action: string
  description: string
  method: string
  path: string
  entityType: string | null
  entityId: string | null
  metadata: unknown
  createdAt: string
}

export type AuditLogsPage = {
  items: AuditLogRow[]
  total: number
}

export function listAuditLogs(
  token: string,
  params: {
    limit?: number
    offset?: number
    userId?: string
    q?: string
    method?: string
    entityType?: string
    dateFrom?: string
    dateTo?: string
  } = {},
) {
  const qs = new URLSearchParams()
  if (params.limit != null) qs.set('limit', String(params.limit))
  if (params.offset != null) qs.set('offset', String(params.offset))
  if (params.userId?.trim()) qs.set('userId', params.userId.trim())
  if (params.q?.trim()) qs.set('q', params.q.trim())
  if (params.method?.trim()) qs.set('method', params.method.trim())
  if (params.entityType?.trim()) qs.set('entityType', params.entityType.trim())
  if (params.dateFrom?.trim()) qs.set('dateFrom', params.dateFrom.trim())
  if (params.dateTo?.trim()) qs.set('dateTo', params.dateTo.trim())
  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  return apiFetch<AuditLogsPage>(`/audit/logs${suffix}`, { token })
}
