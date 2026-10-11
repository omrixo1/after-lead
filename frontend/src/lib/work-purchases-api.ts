import { ApiError, NETWORK_ERROR_STATUS, apiFetch } from '@/lib/api'
import { getApiFetchBase } from '@/lib/api-base'

export type WorkPurchaseRow = {
  id: string
  userId: string
  motive: string
  description: string | null
  spentAt: string
  amountTnd: number
  receiptAvailable: boolean
  /** Présent si le serveur expose une URL publique (AWS_S3_PUBLIC_BASE_URL). */
  receiptPublicUrl?: string | null
  createdAt: string
  updatedAt: string
  employeeEmail?: string
  employeeFullName?: string | null
}

export type WorkPurchasesListPage = {
  data: WorkPurchaseRow[]
  total: number
  nextCursor: string | null
  hasMore: boolean
}

export const WORK_PURCHASES_PAGE_SIZE = 50

/** Liste complète (legacy) — préférer {@link fetchWorkPurchasesPage} côté UI. */
export function listWorkPurchases(token: string) {
  return apiFetch<WorkPurchaseRow[]>('/work-purchases', { token })
}

export function fetchWorkPurchasesPage(
  token: string,
  opts?: { cursor?: string; limit?: number },
) {
  const params = new URLSearchParams()
  params.set('limit', String(opts?.limit ?? WORK_PURCHASES_PAGE_SIZE))
  if (opts?.cursor?.trim()) params.set('cursor', opts.cursor.trim())
  return apiFetch<WorkPurchasesListPage>(`/work-purchases?${params.toString()}`, { token })
}

export async function createWorkPurchase(
  token: string,
  input: {
    motive: string
    description?: string
    spentAt?: string
    amountTnd: number
    receiptFile?: File | null
  },
): Promise<WorkPurchaseRow> {
  const fd = new FormData()
  fd.set('motive', input.motive.trim())
  if (input.description?.trim()) fd.set('description', input.description.trim())
  if (input.spentAt) fd.set('spentAt', input.spentAt)
  fd.set('amountTnd', String(input.amountTnd))
  if (input.receiptFile) fd.set('receipt', input.receiptFile)

  const base = getApiFetchBase()
  const headers = new Headers()
  headers.set('Authorization', `Bearer ${token}`)
  const apiKey = import.meta.env.VITE_API_KEY as string | undefined
  if (apiKey?.trim()) headers.set('x-api-key', apiKey.trim())

  let res: Response
  try {
    res = await fetch(`${base}/work-purchases`, { method: 'POST', headers, body: fd })
  } catch (e) {
    const reason = (e as Error).message || 'Erreur réseau'
    throw new ApiError(NETWORK_ERROR_STATUS, reason, undefined)
  }
  const text = await res.text()
  let body: unknown
  try {
    body = text ? (JSON.parse(text) as unknown) : null
  } catch {
    body = text
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      typeof body === 'object' && body && 'message' in body
        ? String((body as { message?: unknown }).message)
        : res.statusText,
      body,
    )
  }
  return body as WorkPurchaseRow
}

export async function updateWorkPurchase(
  token: string,
  id: string,
  input: {
    motive: string
    description: string
    spentAt?: string
    amountTnd: number
    receiptFile?: File | null
  },
): Promise<WorkPurchaseRow> {
  const fd = new FormData()
  fd.set('motive', input.motive.trim())
  fd.set('description', input.description.trim())
  if (input.spentAt) fd.set('spentAt', input.spentAt)
  fd.set('amountTnd', String(input.amountTnd))
  if (input.receiptFile) fd.set('receipt', input.receiptFile)

  const base = getApiFetchBase()
  const headers = new Headers()
  headers.set('Authorization', `Bearer ${token}`)
  const apiKey = import.meta.env.VITE_API_KEY as string | undefined
  if (apiKey?.trim()) headers.set('x-api-key', apiKey.trim())

  let res: Response
  try {
    res = await fetch(`${base}/work-purchases/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: fd,
    })
  } catch (e) {
    const reason = (e as Error).message || 'Erreur réseau'
    throw new ApiError(NETWORK_ERROR_STATUS, reason, undefined)
  }
  const text = await res.text()
  let body: unknown
  try {
    body = text ? (JSON.parse(text) as unknown) : null
  } catch {
    body = text
  }
  if (!res.ok) {
    throw new ApiError(
      res.status,
      typeof body === 'object' && body && 'message' in body
        ? String((body as { message?: unknown }).message)
        : res.statusText,
      body,
    )
  }
  return body as WorkPurchaseRow
}

export function deleteWorkPurchase(token: string, id: string) {
  return apiFetch<unknown>(`/work-purchases/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token,
  }).then(() => undefined)
}

function authHeaders(token: string): Headers {
  const headers = new Headers()
  headers.set('Authorization', `Bearer ${token}`)
  const apiKey = import.meta.env.VITE_API_KEY as string | undefined
  if (apiKey?.trim()) headers.set('x-api-key', apiKey.trim())
  return headers
}

export async function fetchWorkPurchaseReceiptBlob(token: string, id: string): Promise<Blob> {
  const base = getApiFetchBase()
  let res: Response
  try {
    res = await fetch(`${base}/work-purchases/${encodeURIComponent(id)}/receipt`, {
      headers: authHeaders(token),
    })
  } catch (e) {
    const reason = (e as Error).message || 'Erreur réseau'
    throw new ApiError(NETWORK_ERROR_STATUS, reason, undefined)
  }
  if (!res.ok) {
    const text = await res.text()
    throw new ApiError(res.status, text || res.statusText, undefined)
  }
  return res.blob()
}
