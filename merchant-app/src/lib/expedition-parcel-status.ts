/** i18n-ignore-file — status chip mapping; copy lives in expedition-messages. */
import type { MessageKey } from '@/lib/i18n'

const MISSING_MARKER = 'Manquant'

export function parcelStatusChip(
  row: {
    status: string
    cancelled?: boolean
    lastError?: string | null
  },
  lotHanded: boolean,
): { key: MessageKey; className: string } {
  if (row.cancelled || row.status === 'CANCELLED') {
    return {
      key: 'exp.parcels.status.cancelled',
      className: 'bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200',
    }
  }
  if (row.lastError?.includes(MISSING_MARKER)) {
    return {
      key: 'exp.parcels.status.missing',
      className: 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-200',
    }
  }
  if (row.lastError) {
    return {
      key: 'exp.parcels.status.carrierError',
      className: 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-200',
    }
  }
  if (row.status === 'DELIVERED' || row.status === 'PAID') {
    return {
      key: 'exp.parcels.status.delivered',
      className: 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200',
    }
  }
  if (row.status.startsWith('RETURN')) {
    return {
      key: 'exp.parcels.status.return',
      className: 'bg-orange-100 text-orange-900 dark:bg-orange-950/50 dark:text-orange-200',
    }
  }
  if (lotHanded || row.status === 'OUT_FOR_DELIVERY' || row.status === 'SHIPPED') {
    return {
      key: 'exp.parcels.status.handed',
      className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
    }
  }
  return {
    key: 'exp.parcels.status.toHand',
    className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  }
}
