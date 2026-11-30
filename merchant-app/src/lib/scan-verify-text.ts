import type { MessageKey } from '@/lib/i18n'
import type { ScanVerifyResult } from '@/lib/shipping-api'
import { orderStatusText } from '@/lib/stage-label'

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

/** Replaces the backend (FR) message and status label with text in the user's language. */
export function localizeScanVerify(res: ScanVerifyResult, t: Translate): ScanVerifyResult {
  const statusLabel = res.status ? orderStatusText(res.status, t, res.statusLabel) : res.statusLabel
  return { ...res, statusLabel, message: scanVerifyMessage(res, statusLabel, t) }
}

function scanVerifyMessage(res: ScanVerifyResult, statusLabel: string | undefined, t: Translate): string {
  switch (res.verification) {
    case 'ok':
      return 'OK'
    case 'lot': {
      if (!res.lotRef || res.orderCount == null) return res.message
      const base = t('scanUi.verify.lotSummary', { ref: res.lotRef, count: res.orderCount })
      const refs = res.removeRefs ?? []
      if (!refs.length) return base
      const more = (res.removeTotal ?? refs.length) > refs.length ? '…' : ''
      return base + t('scanUi.verify.lotRemove', { refs: `${refs.join(', ')}${more}` })
    }
    case 'already_ready':
      return t('scanUi.verify.alreadyReady')
    case 'revoked':
      return res.lotId ? t('scanUi.verify.lotRevoked') : t('scanUi.verify.revoked')
    case 'cancelled':
      return t('scanUi.verify.cancelled')
    case 'other_workspace':
      return t('scanUi.verify.otherWorkspace')
    case 'label_stale':
      return t('scanUi.verify.labelStale')
    case 'wrong_status':
      return t('scanUi.verify.wrongStatus', { status: statusLabel || res.status || '—' })
    default:
      return t('scanUi.verify.unknown')
  }
}
