import { useState } from 'react'

import { StatusBadge } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  confirmationOutcomeMessageKey,
  type ConfirmationOrderCard,
} from '@/lib/confirmation-api'
import { formatOrderNumber } from '@/lib/format-order-ref'
import { getAppLocale, useI18n } from '@/lib/i18n'
import { formatMoney } from '@/lib/money'
import { formatRelativeAgoIso } from '@/lib/relative-ago'
import { integrationLabel } from '@/lib/sales-channels-api'
import type { OrderStatusApi } from '@/lib/orders-api'
import { statusTone } from '@/pages/orders/order-status-visuals'

type RelatedOrder = NonNullable<ConfirmationOrderCard['relatedOrders']>[number]

function sourceChip(
  row: RelatedOrder,
  t: ReturnType<typeof useI18n>['t'],
): string {
  if (row.isLead) return t('confirmationQueue.related.sourceLead', { campaign: row.leadCampaign || '—' })
  if (!row.source || row.source === 'manual') return t('confirmationQueue.related.sourceManual')
  return integrationLabel(row.source, t)
}

function productsLabel(row: RelatedOrder, t: ReturnType<typeof useI18n>['t']): string {
  const lines = row.lines ?? []
  if (!lines.length) {
    return row.isLead ? t('confirmationQueue.related.noProductsLead') : t('confirmationQueue.related.noProducts')
  }
  return lines
    .map((l) => `${l.quantity}× ${l.title}${l.variantTitle ? ` · ${l.variantTitle}` : ''}`)
    .join(', ')
}

function totalLabel(row: RelatedOrder): string {
  if (row.isLead || !row.total) return '—'
  return formatMoney(row.total, row.currency)
}

function addressLabel(row: RelatedOrder): string {
  return [row.shippingAddress, row.shippingLocality, row.shippingCity, row.shippingGov, row.shippingLandmark]
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(', ') || '—'
}

export function RelatedOrdersCard({
  orders,
  includeRelated,
  onIncludeRelatedChange,
  onCancelDuplicate,
  cancelBusy,
}: {
  orders: RelatedOrder[]
  includeRelated: boolean
  onIncludeRelatedChange: (next: boolean) => void
  onCancelDuplicate: (orderId: string) => void
  cancelBusy?: boolean
}) {
  const { t } = useI18n()
  const locale = getAppLocale()
  const [openId, setOpenId] = useState<string | null>(null)
  const applyCount = orders.length + 1

  return (
    <div className="rounded-lg border-0 bg-warning-soft/80 px-3 py-2" data-testid="related-orders">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-body-md font-medium text-warning-strong">
          {t('confirmationQueue.related.title', { count: orders.length })}
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <label className="ms-auto inline-flex items-center gap-1.5 text-label">
              <input
                type="checkbox"
                checked={includeRelated}
                onChange={(e) => onIncludeRelatedChange(e.target.checked)}
                className="size-4 accent-inverse"
              />
              {t('confirmationQueue.related.applyAll', { count: applyCount })}
            </label>
          </TooltipTrigger>
          <TooltipContent side="top">
            {t('confirmationQueue.related.applyAllTip', { count: applyCount })}
          </TooltipContent>
        </Tooltip>
      </div>
      <ul className="mt-1.5 flex flex-col gap-1">
        {orders.map((row) => {
          const ref = formatOrderNumber(row.externalNumber)
          const status = (row.status || 'PENDING') as OrderStatusApi
          return (
            <li key={row.id}>
              <Popover open={openId === row.id} onOpenChange={(open) => setOpenId(open ? row.id : null)}>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md px-1 py-0.5 text-start text-body-xs text-warning-strong hover:bg-warning-soft"
                    >
                      <span className="font-medium tabular-nums">{ref}</span>
                      <span className="text-content-secondary">
                        {row.createdAt ? formatRelativeAgoIso(row.createdAt, locale) : '—'}
                      </span>
                      <span className="inline-flex items-center rounded-md bg-fill px-1.5 py-0.5 text-content-secondary">
                        {sourceChip(row, t)}
                      </span>
                      <span className="min-w-0 truncate">{productsLabel(row, t)}</span>
                      <span className="tabular-nums">{totalLabel(row)}</span>
                      <StatusBadge tone={statusTone(status)}>{t(`workflow.status.${status}` as 'workflow.status.PENDING')}</StatusBadge>
                    </button>
                  </PopoverTrigger>
                  {row.probableDuplicate ? (
                    <>
                      <span className="inline-flex items-center rounded-md bg-critical-strong px-1.5 py-0.5 text-body-xs font-semibold text-on-inverse">
                        {t('orderDrawer.probableDuplicate')}
                      </span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={cancelBusy}
                        onClick={() => onCancelDuplicate(row.id)}
                      >
                        {t('confirmationQueue.related.cancelDuplicate')}
                      </Button>
                    </>
                  ) : null}
                </div>
                <PopoverContent align="start" className="w-80 gap-2 p-3" data-testid="related-order-preview">
                  <p className="text-body-md font-medium">
                    {t('confirmationQueue.related.preview')} · {ref}
                  </p>
                  <div>
                    <p className="text-label text-content-secondary">{t('confirmationQueue.related.lines')}</p>
                    <p className="text-body-sm">{productsLabel(row, t)}</p>
                  </div>
                  <div>
                    <p className="text-label text-content-secondary">{t('confirmationQueue.related.address')}</p>
                    <p className="text-body-sm" dir="auto">
                      {addressLabel(row)}
                    </p>
                  </div>
                  <div>
                    <p className="text-label text-content-secondary">{t('confirmationQueue.related.history')}</p>
                    {(row.attempts ?? []).length ? (
                      <ul className="mt-0.5 flex flex-col gap-0.5">
                        {(row.attempts ?? []).map((a) => {
                          const key = confirmationOutcomeMessageKey(a.outcome)
                          return (
                            <li key={a.id} className="text-body-xs text-content-secondary">
                              {key ? t(key) : a.outcome}
                              {a.createdAt ? ` · ${formatRelativeAgoIso(a.createdAt, locale)}` : ''}
                            </li>
                          )
                        })}
                      </ul>
                    ) : (
                      <p className="text-body-xs text-content-secondary">{t('confirmationQueue.related.historyEmpty')}</p>
                    )}
                  </div>
                </PopoverContent>
              </Popover>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
