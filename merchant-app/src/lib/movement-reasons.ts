import { isStoredReasonCode, matchStoredReason, type StoredReasonParams } from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

export type StoredReasonRow = {
  reason?: string | null
  reasonCode?: string | null
  reasonParams?: unknown
}

/**
 * Stored reason (stock movement, order history) in the UI language: from `reasonCode` when stored,
 * else matched from the legacy text (FR / EN / AR); free-text reasons unchanged.
 */
export function localizeStoredReason(row: StoredReasonRow, t: Translate): string {
  const hit = isStoredReasonCode(row.reasonCode)
    ? { code: row.reasonCode, params: (row.reasonParams as StoredReasonParams | null) ?? undefined }
    : matchStoredReason(row.reason)
  if (!hit) return (row.reason ?? '').trim()
  const params = hit.params
    ? Object.fromEntries(
        Object.entries(hit.params).map(([k, v]) => [
          k,
          k === 'reason' ? localizeStoredReason({ reason: String(v) }, t) : v,
        ]),
      )
    : undefined
  return t(`reason.${hit.code}` as MessageKey, params)
}

/** Movement reason text in the UI language (legacy rows without a code). */
export function localizeMovementReason(reason: string | null | undefined, t: Translate): string {
  return localizeStoredReason({ reason }, t)
}
