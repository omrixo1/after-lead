import { apiFetch } from '@/lib/api'
import { getApiFetchBase } from '@/lib/api-base'

export type ActivityActorType = 'USER' | 'SYSTEM' | 'INTEGRATION' | 'AI' | 'PLATFORM_STAFF'
export type ActivityResult = 'SUCCESS' | 'FAILURE'
export type ActivitySource = 'WEB' | 'API' | 'WEBHOOK' | 'SCHEDULER' | 'SCAN' | 'POS' | 'AI'

export type ActivityListItem = {
  id: string
  occurredAt: string
  actorType: ActivityActorType
  actorUserId: string | null
  actorName: string | null
  actorRole: string | null
  action: string
  category: string | null
  entityType: string | null
  entityId: string | null
  entityRef: string | null
  /** Readable « Élément »: the stored ref, else a name resolved by the API (workspace, manifest). */
  entityLabel?: string | null
  summaryKey: string | null
  summaryParams: Record<string, unknown> | null
  description: string
  source: ActivitySource | null
  result: ActivityResult
  correlationId: string | null
  requestId: string | null
  hasChanges: boolean
  /** Settings rows only (« field : before → after »). */
  changes?: Record<string, { before: unknown; after: unknown }> | null
}

export type ActivityDetail = ActivityListItem & {
  changes: Record<string, { before: unknown; after: unknown }> | null
  metadata: unknown
  ip: string | null
  userAgent: string | null
  prevHash: string | null
  rowHash: string | null
  method: string
  path: string
  related: Array<{
    id: string
    occurredAt: string
    action: string
    entityRef: string | null
    entityType: string | null
    entityId: string | null
    summaryKey: string | null
    summaryParams: unknown
    description: string
    result: ActivityResult
  }>
}

export type ActivityListQuery = {
  cursor?: string | null
  take?: number
  /** Page 1-based (pagination solide). */
  page?: number
  q?: string
  from?: string
  to?: string
  actorIds?: string
  actorTypes?: string
  categories?: string
  actions?: string
  result?: ActivityResult
  entityType?: string
  entityId?: string
  correlationId?: string
  requestId?: string
}

export type ActivityListResponse = {
  items: ActivityListItem[]
  nextCursor: string | null
  take: number
  total: number | null
  page: number | null
  pageCount: number | null
}

function qs(query: ActivityListQuery): string {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v == null || v === '') continue
    p.set(k, String(v))
  }
  const s = p.toString()
  return s ? `?${s}` : ''
}

export function fetchActivityLog(token: string, query: ActivityListQuery = {}) {
  return apiFetch<ActivityListResponse>(`/activity${qs(query)}`, { token })
}

export function fetchActivityEvent(token: string, id: string) {
  return apiFetch<ActivityDetail>(`/activity/${encodeURIComponent(id)}`, { token })
}

export async function exportActivityCsv(
  token: string,
  body: Record<string, unknown>,
): Promise<Blob> {
  const base = getApiFetchBase()
  const res = await fetch(`${base}/activity/export`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.blob()
}

export function fetchActivityRetention(token: string) {
  return apiFetch<{ activityLogRetentionMonths: number }>('/activity/settings/retention', {
    token,
  })
}

export function patchActivityRetention(token: string, months: number) {
  return apiFetch<{ activityLogRetentionMonths: number }>('/activity/settings/retention', {
    token,
    method: 'PATCH',
    body: JSON.stringify({ activityLogRetentionMonths: months }),
  })
}
