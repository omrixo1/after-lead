import { apiFetch } from '@/lib/api'

export type BugReportListRow = {
  id: string
  ref: string
  status: 'NEW' | 'IN_PROGRESS' | 'RESOLVED' | 'IGNORED'
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'
  pageUrl: string | null
  pageTitle: string | null
  description: string
  sourceApp: string
  createdAt: string
  tenantId: string | null
  tenant: { id: string; name: string; slug: string } | null
  user: { id: string; email: string; fullName: string | null }
}

export type BugReportDetail = BugReportListRow & {
  contextJson: unknown
  requestIdHint: string | null
  merchantReply: string | null
  resolvedAt: string | null
  attachments: Array<{
    id: string
    kind: 'SCREENSHOT' | 'AUDIO' | 'EXTRA'
    fileName: string
    mimeType: string
    sizeBytes: number
    url: string
  }>
  notes: Array<{
    id: string
    body: string
    createdAt: string
    author: { id: string; email: string; fullName: string | null }
  }>
  linkedApiErrors: Array<{
    id: string
    requestId: string
    code: string
    message: string
    feature: string
    createdAt: string
  }>
}

export function listBugReports(
  token: string,
  query: { status?: string; priority?: string; q?: string; page?: number } = {},
) {
  const params = new URLSearchParams()
  if (query.status) params.set('status', query.status)
  if (query.priority) params.set('priority', query.priority)
  if (query.q) params.set('q', query.q)
  if (query.page) params.set('page', String(query.page))
  const qs = params.toString()
  return apiFetch<{ total: number; page: number; pageSize: number; rows: BugReportListRow[] }>(
    `/platform/bug-reports${qs ? `?${qs}` : ''}`,
    { token },
  )
}

export function getBugReport(token: string, idOrRef: string) {
  return apiFetch<BugReportDetail>(`/platform/bug-reports/${encodeURIComponent(idOrRef)}`, { token })
}

export function updateBugReport(
  token: string,
  idOrRef: string,
  body: { status?: string; priority?: string; merchantReply?: string | null },
) {
  return apiFetch(`/platform/bug-reports/${encodeURIComponent(idOrRef)}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function addBugReportNote(token: string, idOrRef: string, body: string) {
  return apiFetch(`/platform/bug-reports/${encodeURIComponent(idOrRef)}/notes`, {
    token,
    method: 'POST',
    body: JSON.stringify({ body }),
  })
}

export async function submitPlatformBugReport(
  token: string,
  input: {
    description: string
    context: unknown
    requestIdHint?: string | null
    pageUrl?: string
    pageTitle?: string
    screenshot?: Blob | null
    audio?: Blob | null
    attachments?: File[]
  },
) {
  const form = new FormData()
  form.append('description', input.description)
  form.append('contextJson', JSON.stringify(input.context ?? {}))
  if (input.requestIdHint) form.append('requestIdHint', input.requestIdHint)
  if (input.pageUrl) form.append('pageUrl', input.pageUrl)
  if (input.pageTitle) form.append('pageTitle', input.pageTitle)
  if (input.screenshot) form.append('screenshot', input.screenshot, 'screenshot.png')
  if (input.audio) form.append('audio', input.audio, 'voice.webm')
  for (const f of input.attachments ?? []) form.append('attachments', f, f.name)
  return apiFetch<{ id: string; ref: string }>(`/platform/bug-reports`, {
    token,
    method: 'POST',
    body: form,
  })
}
