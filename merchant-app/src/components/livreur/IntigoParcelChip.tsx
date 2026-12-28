import { Badge, Button } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import { localizeStoredReason } from '@/lib/movement-reasons'

const AL_TRACKING = /^AL/i

export function isIntigoNid(tracking: string | null | undefined): boolean {
  const t = tracking?.trim() ?? ''
  return Boolean(t) && !AL_TRACKING.test(t)
}

export function IntigoParcelChip({
  carrierKey,
  trackingNumber,
  shipmentLastError,
  onRetry,
  retrying,
}: {
  carrierKey?: string | null
  trackingNumber?: string | null
  shipmentLastError?: string | null
  onRetry?: () => void
  retrying?: boolean
}) {
  const { t } = useI18n()
  if (carrierKey !== 'intigo') return null
  if (isIntigoNid(trackingNumber)) {
    return (
      <Badge variant="success" className="max-w-full">
        {t('ordersUi.intigo.nid', { nid: trackingNumber!.trim() })}
      </Badge>
    )
  }
  if (shipmentLastError) {
    return (
      <span className="inline-flex max-w-full flex-wrap items-center gap-1">
        <Badge variant="critical" className="max-w-full">
          {t('ordersUi.intigo.error', { reason: localizeStoredReason({ reason: shipmentLastError }, t) })}
        </Badge>
        {onRetry ? (
          <Button type="button" variant="ghost" size="sm" className="h-6 px-2" loading={retrying} onClick={onRetry}>
            {t('ordersUi.intigo.retry')}
          </Button>
        ) : null}
      </span>
    )
  }
  return (
    <Badge variant="info" className="max-w-full">
      {t('ordersUi.intigo.creating')}
    </Badge>
  )
}
