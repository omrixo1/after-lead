import { Badge, Button } from '@afterlead/ui'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { localizeStoredReason } from '@/lib/movement-reasons'

const AL_TRACKING = /^AL/i

export function isIntigoNid(tracking: string | null | undefined): boolean {
  const t = tracking?.trim() ?? ''
  return Boolean(t) && !AL_TRACKING.test(t)
}

/** Stored Intigo create/print errors caused by a missing or invalid pickup address. */
export function isIntigoPickupConfigError(reason: string | null | undefined): boolean {
  if (!reason) return false
  return /ramassage Intigo|pickup address is not configured|عنوان الاستلام لدى Intigo|enlèvement \(pickup\)|pickup\) invalide|Adresse d['’]enlèvement/i.test(
    reason,
  )
}

export function IntigoParcelChip({
  carrierKey,
  trackingNumber,
  shipmentLastError,
  intigoPickupConfigured,
  onRetry,
  retrying,
}: {
  carrierKey?: string | null
  trackingNumber?: string | null
  shipmentLastError?: string | null
  intigoPickupConfigured?: boolean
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
    const reason = localizeStoredReason({ reason: shipmentLastError }, t)
    const configFixed = Boolean(intigoPickupConfigured) && isIntigoPickupConfigError(shipmentLastError)
    const text = configFixed ? t('ordersUi.intigo.configFixed') : t('ordersUi.intigo.error', { reason })
    return (
      <span className="inline-flex max-w-full flex-col items-end gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className={
                configFixed
                  ? 'line-clamp-2 max-w-full whitespace-normal text-end text-body-xs text-success-strong'
                  : 'line-clamp-2 max-w-full whitespace-normal text-end text-body-xs text-critical-strong'
              }
            >
              {text}
            </span>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs text-start">
            {configFixed ? reason : text}
          </TooltipContent>
        </Tooltip>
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
