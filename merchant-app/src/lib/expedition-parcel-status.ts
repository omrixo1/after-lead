/** i18n-ignore-file — status chip mapping; copy lives in expedition-messages. */
import type { StatusTone } from '@/components/data-table'
import type { MessageKey } from '@/lib/i18n'

const MISSING_MARKER = 'Manquant'

export function parcelStatusChip(
  row: {
    status: string
    cancelled?: boolean
    lastError?: string | null
  },
  lotHanded: boolean,
): { key: MessageKey; tone: StatusTone } {
  if (row.cancelled || row.status === 'CANCELLED') {
    return {
      key: 'exp.parcels.status.cancelled',
      tone: 'critical',
    }
  }
  if (row.lastError?.includes(MISSING_MARKER)) {
    return {
      key: 'exp.parcels.status.missing',
      tone: 'critical',
    }
  }
  if (row.lastError) {
    return {
      key: 'exp.parcels.status.carrierError',
      tone: 'critical',
    }
  }
  if (row.status === 'DELIVERED' || row.status === 'PAID') {
    return {
      key: 'exp.parcels.status.delivered',
      tone: 'neutral',
    }
  }
  if (row.status.startsWith('RETURN')) {
    return {
      key: 'exp.parcels.status.return',
      tone: 'critical',
    }
  }
  if (lotHanded || row.status === 'OUT_FOR_DELIVERY' || row.status === 'SHIPPED') {
    return {
      key: 'exp.parcels.status.handed',
      tone: 'info',
    }
  }
  return {
    key: 'exp.parcels.status.toHand',
    tone: 'caution',
  }
}
