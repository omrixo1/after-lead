import type { MessageKey } from '@/lib/i18n'
import { localizeStoredReason } from '@/lib/movement-reasons'
import { workflowStatusKey } from '@/lib/stage-label'

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

export type ShipmentTimelineEvent = {
  at: string
  label: string
  detail?: string | null
  reasonCode?: string | null
  reasonParams?: unknown
  kind?: 'label_printed' | 'manifest' | 'synced' | 'carrier_status' | 'status' | 'carrier_event'
  status?: string
  code?: string
  count?: number
  tracking?: string
}

const MANIFEST_STATUSES = new Set(['OPEN', 'CLOSED', 'VALIDATED', 'IN_TRANSIT', 'DONE'])

/** Label + detail of a shipment timeline entry in the user's language; carrier texts stay as received. */
export function shipmentEventText(e: ShipmentTimelineEvent, t: Translate): { label: string; detail: string | null } {
  const detail = e.detail ?? null
  switch (e.kind) {
    case 'label_printed':
      return {
        label: t('shippingUi.event.labelPrinted'),
        detail: e.count ? t('shippingUi.event.printCount', { count: e.count }) : null,
      }
    case 'manifest':
      return {
        label: t('shippingUi.event.manifest', { code: e.code ?? '' }),
        detail:
          e.status && MANIFEST_STATUSES.has(e.status)
            ? t(`shippingUi.manifestStatus.${e.status}` as MessageKey)
            : detail,
      }
    case 'synced':
      return {
        label: t('shippingUi.event.synced'),
        detail: e.tracking ? t('shippingUi.event.tracking', { tracking: e.tracking }) : null,
      }
    case 'carrier_status':
      return { label: t('shippingUi.event.carrierStatus'), detail }
    case 'status': {
      const key = workflowStatusKey(e.status)
      return {
        label: key ? t(key) : e.label,
        detail: detail
          ? localizeStoredReason({ reason: detail, reasonCode: e.reasonCode, reasonParams: e.reasonParams }, t)
          : null,
      }
    }
    default:
      return { label: e.label, detail }
  }
}
