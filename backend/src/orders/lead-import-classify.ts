import { normalizeTnPhone } from '../apps/core/normalized-order'

export const LEAD_IMPORT_MAX = 5000

export type LeadImportRowInput = {
  phone?: string | null
  name?: string | null
  product?: string | null
  note?: string | null
}

export type LeadPreviewBucket =
  | 'valid'
  | 'fileDuplicate'
  | 'existingDuplicate'
  | 'blacklist'
  | 'invalid'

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

export type ExistingPhoneHit = {
  id: string
  externalNumber: string | null
  status: string
  createdAt: Date
}

const CLOSED = new Set(['CANCELLED', 'DELIVERED', 'PAID', 'RETURNED'])

/** Same stored form as Order.phoneNormalized, plus an 8-digit Tunisian check. */
export function leadPhoneNormalized(raw: string | null | undefined): string | null {
  const normalized = normalizeTnPhone(raw)
  if (!normalized) return null
  const digits = normalized.replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('216')) return `+${digits}`
  return null
}

/** Canonical +216 key, including stored values that are only the 8 local digits. */
export function leadPhoneKey(raw: string | null | undefined): string | null {
  const direct = leadPhoneNormalized(raw)
  if (direct) return direct
  const digits = String(raw ?? '').replace(/\D/g, '')
  if (digits.length >= 8) return leadPhoneNormalized(digits.slice(-8))
  return null
}

export function leadPhoneLocal8(raw: string | null | undefined): string | null {
  const key = leadPhoneKey(raw)
  return key ? key.replace(/\D/g, '').slice(-8) : null
}

export function isOpenOrderStatus(status: string): boolean {
  return !CLOSED.has(status)
}

export function classifyLeadRows(
  rows: LeadImportRowInput[],
  existingByPhone: Map<string, ExistingPhoneHit[]>,
  blacklist: Set<string>,
  now = new Date(),
): LeadPreviewRow[] {
  const seen = new Set<string>()
  const since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  return rows.map((row, index) => {
    const phoneRaw = String(row.phone ?? '').trim()
    const name = String(row.name ?? '').trim()
    const product = String(row.product ?? '').trim() || null
    const note = String(row.note ?? '').trim() || null
    const phone = leadPhoneKey(phoneRaw)
    const base = { index, phoneRaw, phone, name, product, note, existingOrderId: null, existingExternalNumber: null }
    if (!phone) return { ...base, bucket: 'invalid' as const }
    if (seen.has(phone)) return { ...base, bucket: 'fileDuplicate' as const }
    seen.add(phone)
    if (blacklist.has(phone)) return { ...base, bucket: 'blacklist' as const }
    const hits = existingByPhone.get(phone) ?? []
    const match = hits.find((h) => isOpenOrderStatus(h.status) || h.createdAt >= since)
    if (match) {
      return {
        ...base,
        bucket: 'existingDuplicate' as const,
        existingOrderId: match.id,
        existingExternalNumber: match.externalNumber,
      }
    }
    return { ...base, bucket: 'valid' as const }
  })
}

export function previewCounts(rows: LeadPreviewRow[]) {
  const counts = { valid: 0, fileDuplicate: 0, existingDuplicate: 0, blacklist: 0, invalid: 0, total: rows.length }
  for (const row of rows) counts[row.bucket] += 1
  return counts
}

export function rowsToImport(rows: LeadPreviewRow[], importDuplicates: boolean): LeadPreviewRow[] {
  return rows.filter((row) => {
    if (row.bucket === 'valid') return true
    if (!importDuplicates) return false
    return row.bucket === 'fileDuplicate' || row.bucket === 'existingDuplicate'
  })
}
