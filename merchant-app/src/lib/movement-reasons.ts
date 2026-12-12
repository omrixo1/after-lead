import { isStoredReasonCode, matchStoredReason, type StoredReasonParams } from '@afterlead/shared'

import { confirmationOutcomeLabel } from '@/lib/confirmation-api'
import type { MessageKey } from '@/lib/i18n'

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

export type StoredReasonRow = {
  reason?: string | null
  reasonCode?: string | null
  reasonParams?: unknown
}

function localizeReasonParam(key: string, value: unknown, t: Translate): string | number {
  const raw = value == null ? '' : String(value)
  if (key === 'reason') return localizeStoredReason({ reason: raw }, t)
  if (key === 'outcome') return confirmationOutcomeLabel(raw, t)
  return typeof value === 'number' && Number.isFinite(value) ? value : raw
}

/**
 * Stored reason (stock movement, order history) in the UI language: from `reasonCode` when stored,
 * else matched from the legacy text (FR / EN / AR); free-text reasons unchanged.
 */
export function localizeStoredReason(row: StoredReasonRow, t: Translate): string {
  const hit = isStoredReasonCode(row.reasonCode)
    ? { code: row.reasonCode, params: (row.reasonParams as StoredReasonParams | null) ?? undefined }
    : matchStoredReason(row.reason)
  if (!hit) {
    const raw = (row.reason ?? '').trim()
    // Legacy « Appel: confirmed » / « Call: confirmed » without a structured code.
    const callMatch = /^(?:Appel|Call|مكالمة)\s*:\s*(.+)$/i.exec(raw)
    if (callMatch?.[1]) {
      return t('reason.callOutcome' as MessageKey, {
        outcome: confirmationOutcomeLabel(callMatch[1].trim(), t),
      })
    }
    return raw
  }
  const params = hit.params
    ? Object.fromEntries(
        Object.entries(hit.params).map(([k, v]) => [k, localizeReasonParam(k, v, t)]),
      )
    : undefined
  return t(`reason.${hit.code}` as MessageKey, params)
}

/** Movement reason text in the UI language (legacy rows without a code). */
export function localizeMovementReason(reason: string | null | undefined, t: Translate): string {
  return localizeStoredReason({ reason }, t)
}
