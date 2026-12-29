import { apiFetch } from '@/lib/api'

export type LeadPreviewBucket = 'valid' | 'fileDuplicate' | 'existingDuplicate' | 'blacklist' | 'invalid'

export type LeadPreviewRow = {
  index: number
  phoneRaw: string
  phone: string | null
  name: string
  product: string | null
  note: string | null
  bucket: LeadPreviewBucket
  existingOrderId: string | null
  existingExternalNumber: string | null
}

export type LeadPreviewCounts = {
  valid: number
  fileDuplicate: number
  existingDuplicate: number
  blacklist: number
  invalid: number
  total: number
}

export type LeadImportRowInput = {
  phone?: string
  name?: string
  product?: string
  note?: string
}

export type LeadImportErrorRow = {
  phone: string
  name: string
  product: string | null
  note: string | null
  reason: string
}

export type LeadBatchCounts = LeadPreviewCounts & {
  status: 'running' | 'done' | 'failed' | 'cancelled'
  imported: number
  processed: number
  total: number
  inputTotal?: number
  skipped?: number
  skippedDuplicates?: number
  failed?: number
  errorRows?: LeadImportErrorRow[]
}

export function previewLeadImport(token: string, rows: LeadImportRowInput[]) {
  return apiFetch<{ rows: LeadPreviewRow[]; counts: LeadPreviewCounts }>('/orders/lead-imports/preview', {
    token,
    method: 'POST',
    body: JSON.stringify({ rows }),
  })
}

export function startLeadImport(
  token: string,
  body: {
    boutiqueId: string
    label: string
    queuePriority: 'before' | 'after' | 'mixed'
    importDuplicates: boolean
    defaultProduct?: string
    rows: LeadImportRowInput[]
  },
) {
  return apiFetch<{ id: string; counts: LeadBatchCounts }>('/orders/lead-imports', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export type LeadImportBatchRow = {
  id: string
  label: string
  createdAt: string
  createdBy: string
  createdByName: string | null
  created: number
  called: number
  untouched: number
  cancelled: number
  restorable: number
  canUndo: boolean
  canRestore: boolean
  counts: LeadBatchCounts
}

export function fetchLeadImportBatch(token: string, id: string) {
  return apiFetch<LeadImportBatchRow>(`/orders/lead-imports/${id}`, { token })
}

export function fetchLeadImportBatches(token: string) {
  return apiFetch<LeadImportBatchRow[]>('/orders/lead-imports', { token })
}

export function cancelLeadImport(token: string, id: string) {
  return apiFetch<{ removed: number; kept: number }>(`/orders/lead-imports/${id}/cancel`, {
    token,
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function restoreLeadImport(token: string, id: string) {
  return apiFetch<{ restored: number }>(`/orders/lead-imports/${id}/restore`, {
    token,
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function retryLeadImportErrors(token: string, id: string) {
  return apiFetch<{ id: string; counts: LeadBatchCounts }>(`/orders/lead-imports/${id}/retry`, {
    token,
    method: 'POST',
    body: JSON.stringify({}),
  })
}
