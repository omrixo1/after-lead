import { useEffect, useMemo, useState } from 'react'
import { ConfirmDialog, Input } from '@afterlead/ui'

import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useI18n } from '@/lib/i18n'

import {
  CANCEL_REASON_CODES,
  CANCEL_REASON_LABEL_KEY,
  encodeCancelReason,
  parcelAtCarrier,
  stockHeldStatus,
  stockReleaseLines,
  type CancelReasonCode,
} from './cancel-order-model'
import {
  classifyIntigoCancel,
  intigoCancelOutcomeKey,
  isIntigoCarrier,
  parseIntigoStatusCode,
} from './intigo-cancel-policy'

export type CancelOrderTarget = {
  id: string
  internalId: string
  customer: string
  status: string
  scanLock?: { by: string | null } | null
  trackingNumber?: string | null
  shipmentSyncedAt?: string | null
  carrierKey?: string | null
  carrierStatusRaw?: string | null
  products: Array<{ name: string; qty: number; nonPhysical?: boolean }>
}

export type CancelOrderResult = {
  reason: string
  cancelShipmentIds: string[]
}

export function CancelOrderDialog({
  open,
  orders,
  busy,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  orders: CancelOrderTarget[]
  busy?: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (result: CancelOrderResult) => void
}) {
  const { t } = useI18n()
  const [reason, setReason] = useState<CancelReasonCode | ''>('')
  const [note, setNote] = useState('')
  const [cancelShipment, setCancelShipment] = useState(true)
  const [tried, setTried] = useState(false)

  useEffect(() => {
    if (!open) return
    setReason('')
    setNote('')
    setCancelShipment(true)
    setTried(false)
  }, [open])

  const intigoOrders = orders.filter(
    (o) => isIntigoCarrier(o) && Boolean(o.trackingNumber?.trim() || o.shipmentSyncedAt),
  )
  const atCarrier = orders.filter((o) => parcelAtCarrier(o) && !intigoOrders.includes(o))
  const locked = orders.filter((o) => o.scanLock)
  const stockLines = orders
    .filter((o) => stockHeldStatus(o.status))
    .map((o) => stockReleaseLines(o.products))
    .filter(Boolean)
  const intigoPolicies = intigoOrders.map((o) => classifyIntigoCancel(parseIntigoStatusCode(o.carrierStatusRaw)))
  const intigoBlocked = intigoPolicies.some((p) => !p.cancellable)
  const intigoWarehouse = intigoPolicies.some((p) => p.kind === 'warehouse')

  const consequences = useMemo(() => {
    const items: string[] = []
    if (stockLines.length) items.push(t('ordersUi.cancelStockReleased', { lines: stockLines.join(' · ') }))
    if (locked.length) items.push(t('ordersUi.cancelScanLock'))
    for (const policy of intigoPolicies) {
      if (policy.kind === 'pickup') items.push(t('ordersUi.cancelIntigoPickup'))
      else if (policy.kind === 'warehouse') items.push(t('ordersUi.cancelIntigoWarehouse'))
      else if (policy.kind === 'transit') items.push(t('ordersUi.cancelIntigoTransit'))
      else items.push(t('ordersUi.cancelIntigoBlocked', { reason: t(intigoCancelOutcomeKey(policy)) }))
    }
    return items
  }, [intigoPolicies, locked.length, stockLines, t])

  const title =
    orders.length > 1
      ? t('ordersUi.cancelManyTitle', { count: orders.length })
      : t('ordersUi.cancelTitle', { id: orders[0]?.id ?? '' })

  const reasonMissing = !reason
  const noteMissing = reason === 'OTHER' && !note.trim()

  function submit() {
    setTried(true)
    if (reasonMissing || noteMissing || !reason) return
    onConfirm({
      reason: encodeCancelReason(reason, note),
      cancelShipmentIds: cancelShipment ? atCarrier.map((o) => o.internalId) : [],
    })
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      consequences={consequences}
      tone="danger"
      size="md"
      loading={busy}
      confirmDisabled={busy || intigoBlocked}
      confirmLabel={intigoWarehouse ? t('orders.intigo.cancelConfirmReturn') : t('orderActions.cancel')}
      cancelLabel={t('common.cancel')}
      onConfirm={submit}
    >
      {orders.length > 1 ? (
        <ul className="space-y-1 text-body-md text-content" data-testid="cancel-bulk-summary">
          {orders.map((o) => (
            <li key={o.internalId}>{t('ordersUi.cancelSummary', { id: o.id, customer: o.customer })}</li>
          ))}
        </ul>
      ) : null}
      <div>
        <p className="mb-1.5 text-label">{t('ordersUi.cancelReason')}</p>
        <Select value={reason || undefined} onValueChange={(v) => setReason(v as CancelReasonCode)}>
          <SelectTrigger className="h-9 w-full" data-testid="cancel-reason" aria-invalid={tried && reasonMissing}>
            <SelectValue placeholder={t('ordersUi.cancelReason')} />
          </SelectTrigger>
          <SelectContent>
            {CANCEL_REASON_CODES.map((code) => (
              <SelectItem key={code} value={code}>
                {t(CANCEL_REASON_LABEL_KEY[code])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {tried && reasonMissing ? (
          <p className="mt-1 text-body-sm text-critical-strong">{t('ordersUi.cancelReasonRequired')}</p>
        ) : null}
      </div>
      {reason === 'OTHER' ? (
        <div>
          <p className="mb-1.5 text-label">{t('ordersUi.cancelNote')}</p>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            data-testid="cancel-note"
            aria-invalid={tried && noteMissing}
          />
          {tried && noteMissing ? (
            <p className="mt-1 text-body-sm text-critical-strong">{t('ordersUi.cancelNoteRequired')}</p>
          ) : null}
        </div>
      ) : null}
      {atCarrier.length > 0 ? (
        <label className="flex items-start gap-2 text-body-md">
          <Checkbox checked={cancelShipment} onCheckedChange={(v) => setCancelShipment(v === true)} />
          <span>{t('ordersUi.cancelAtCarrier')}</span>
        </label>
      ) : null}
    </ConfirmDialog>
  )
}
