/** i18n-ignore-file — status chip mapping; copy lives in expedition-messages. */
import type { StatusTone } from '@/components/data-table'
import type { MessageKey } from '@/lib/i18n'
import type { LifecycleProgress } from '@afterlead/ui'

const MISSING_MARKER = 'Manquant'

export function parcelStatusChip(
  row: {
    status: string
    cancelled?: boolean
    lastError?: string | null
  },
  lotHanded: boolean,
): { key: MessageKey; tone: StatusTone; progress: LifecycleProgress; muted?: boolean } {
  if (row.cancelled || row.status === 'CANCELLED') {
    return {
      key: 'exp.parcels.status.cancelled',
      tone: 'neutral',
      progress: 'complete',
      muted: true,
    }
  }
  if (row.lastError?.includes(MISSING_MARKER)) {
    return {
      key: 'exp.parcels.status.missing',
      tone: 'critical',
      progress: 'incomplete',
    }
  }
  if (row.lastError) {
    return {
      key: 'exp.parcels.status.carrierError',
      tone: 'critical',
      progress: 'incomplete',
    }
  }
  if (row.status === 'DELIVERED' || row.status === 'PAID') {
    return {
      key: 'exp.parcels.status.delivered',
      tone: 'success',
      progress: 'complete',
    }
  }
  if (row.status.startsWith('RETURN')) {
    return {
      key: 'exp.parcels.status.return',
      tone: row.status === 'RETURNED' ? 'neutral' : 'warning',
      progress: row.status === 'RETURNED' ? 'complete' : 'partial',
    }
  }
  if (lotHanded || row.status === 'OUT_FOR_DELIVERY' || row.status === 'SHIPPED') {
    return {
      key: 'exp.parcels.status.handed',
      tone: 'info',
      progress: 'partial',
    }
  }
  return {
    key: 'exp.parcels.status.toHand',
    tone: 'caution',
    progress: 'incomplete',
  }
}
