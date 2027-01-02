import type { ReactNode } from 'react'
import { Phone } from 'lucide-react'

import { StatusPill } from '@afterlead/ui'

import { Badge } from '@/components/ui/badge'
import { statusTone } from '@/components/data-table'
import { AddressCard } from '@/components/address/AddressCard'
import { ConfirmationAddressCard } from '@/components/address/ConfirmationAddressCard'
import { toAddressValue, type AddressValue } from '@/components/address/address-model'
import { formatOrderRef } from '@/lib/format-order-ref'
import type { OrderStatusApi } from '@/lib/orders-api'
import { shortDate } from '@/lib/tunis-day'
import { useI18n } from '@/lib/i18n'
import { statusMuted, statusProgress, statusTone as lifecycleTone } from '@/pages/orders/order-status-visuals'
import { cn } from '@/lib/utils'
import { CustomerHistoryLine } from '@/pages/orders/CustomerHistoryLine'
import { ConfirmationAddressCardSkeleton } from '@/components/skeletons/page-skeletons'
import type { ConfirmationOrderCard } from '@/lib/confirmation-api'

/** Patch sent to the API (same keys as the card). */
export type AddressPatch = Partial<AddressValue>

/**
 * Customer block of the confirmation card: name + badges on one line, then the shared delivery address card.
 */
export function CustomerAddressBlock({
  order,
  requireDelegation,
  onSave,
  onDraftChange,
  onUnsavedChange,
  onAgentEditChange,
  layout = 'default',
  statusLabel,
  statusApi,
  statusToneClass,
  createdAgo,
  attemptLine,
  parcelBadge,
  carrierAccountId,
  focusAddressSearch,
  addressPending,
}: {
  order: {
    customerName: string
    id: string
    isLead?: boolean
    leadCampaign?: string | null
    externalNumber?: string | null
    phone2?: string | null
    shippingAddress: string
    shippingGov: string | null
    shippingCity: string
    shippingLocality?: string | null
    shippingLandmark?: string | null
    shippingZip?: string | null
    customerAddressRaw?: string | null
    phone?: string
    phoneE164?: string
    attempts?: ConfirmationOrderCard['attempts']
    history: {
      ready?: boolean
      count: number
      delivered?: number
      returned?: number
      refused?: number
      lastCallAt?: string | null
      returnRate?: number
      highRisk?: boolean
      items?: Array<{
        id?: string
        externalNumber?: string | null
        status?: string
        total?: number
        currency?: string
        createdAt?: string
        carrierStatusRaw?: string | null
      }>
    }
    probableDuplicate?: boolean
    phoneOrdersIn48h?: { count: number; others?: Array<{ id: string; externalNumber: string | null }> } | null
    externalChangedAt?: string | null
    relatedCount?: number
    deliveryNotBefore?: string | null
  }
  /** The order's carrier needs a délégation (picked from the list). */
  requireDelegation: boolean
  onSave: (patch: AddressPatch) => Promise<unknown> | void
  /** Unsaved edits of the address card, with the order they belong to. */
  onDraftChange?: (orderId: string, draft: AddressValue) => void
  /** Confirmation: the address card is in edit mode and Enregistrer has not been pressed. */
  onUnsavedChange?: (orderId: string, unsaved: boolean) => void
  /** Confirmation: the agent typed or picked a field (the automatic guess does not count). */
  onAgentEditChange?: (orderId: string, edited: boolean) => void
  layout?: 'default' | 'confirmation'
  statusLabel?: string
  /** Prefer API status so the shared StatusPill (tone + progress) is used. */
  statusApi?: OrderStatusApi | string
  /** @deprecated Prefer statusApi — raw soft classes for legacy callers. */
  statusToneClass?: string
  createdAgo?: string
  attemptLine?: string
  /** Parcel mode: is a ready bag available for this order (green) or not (orange)? Shown next to the status. */
  parcelBadge?: { ready: boolean; label: string; title?: string } | null
  /** Confirmation layout: the order's carrier (coverage + fee of each place in the address search). */
  carrierAccountId?: string | null
  /** Confirmation layout: bump to open the address card on its search (shortcut D). */
  focusAddressSearch?: number
  /** Search open: keep the customer header, skeleton the address card until the full card arrives. */
  addressPending?: boolean
}) {
  const { t } = useI18n()
  const history = order.history
  const badge = 'inline-flex shrink-0 items-center whitespace-nowrap rounded-lg px-1.5 py-0.5 text-badge'
  const returns = (history.items ?? []).filter((h) => h.status === 'RETURNED').length
  const historyText =
    history.count > 0
      ? t('confirmationQueue.customer.returning', { orders: history.count, returns }) +
        (history.highRisk ? t('confirmationQueue.customer.returnRate', { rate: history.returnRate ?? 0 }) : '')
      : ''
  const confirmation = layout === 'confirmation'

  if (confirmation) {
    return (
      <div className="flex min-w-0 flex-col gap-[10px]" data-testid="customer-block">
        <MotionlessCustomerCard
          order={order}
          statusLabel={statusLabel}
          statusApi={statusApi}
          statusToneClass={statusToneClass}
          createdAgo={createdAgo}
          attemptLine={attemptLine}
          historyText={historyText}
          parcelBadge={parcelBadge}
        />
        {addressPending ? (
          <ConfirmationAddressCardSkeleton />
        ) : (
          <ConfirmationAddressCard
            value={toAddressValue(order)}
            onSave={onSave}
            onDraftChange={onDraftChange ? (draft) => onDraftChange(order.id, draft) : undefined}
            onUnsavedChange={onUnsavedChange ? (unsaved) => onUnsavedChange(order.id, unsaved) : undefined}
            onAgentEditChange={onAgentEditChange ? (edited) => onAgentEditChange(order.id, edited) : undefined}
            customerRaw={order.customerAddressRaw}
            carrierAccountId={carrierAccountId}
            focusSearchRequest={focusAddressSearch}
            className="rounded-[12px] px-[14px] py-[12px]"
          />
        )}
      </div>
    )
  }

  return (
    <div className="min-w-0 space-y-2" data-testid="customer-block">
      <div className="flex h-8 items-center gap-2">
        <p className="min-w-0 shrink truncate text-chart-value text-content" dir="auto">
          {order.customerName}
        </p>
        {order.isLead ? (
          <Badge variant="ai" data-testid="lead-badge">
            <Phone aria-hidden />
            {t('leads.badge', { campaign: order.leadCampaign || '—' })}
          </Badge>
        ) : null}
        <div className="flex min-w-0 max-w-[65%] items-center gap-1.5 overflow-hidden">
          {history.count > 0 ? (
            <span
              title={historyText}
              className={cn(
                badge,
                'min-w-0 shrink truncate',
                history.highRisk
                  ? 'bg-critical-soft text-critical-strong'
                  : 'bg-fill text-content',
              )}
            >
              <span className="truncate">{historyText}</span>
            </span>
          ) : (
            <span className={cn(badge, 'bg-fill text-content-secondary')}>
              {t('confirmationQueue.customer.new')}
            </span>
          )}
          {order.probableDuplicate || (order.phoneOrdersIn48h?.count ?? 0) > 1 ? (
            <span className={cn(badge, 'bg-critical-strong font-semibold text-on-inverse')}>{t('orderDrawer.probableDuplicate')}</span>
          ) : null}
          {order.externalChangedAt ? (
            <span className={cn(badge, 'bg-warning-soft text-warning-strong')}>
              {t('orderDrawer.changedOnShop')}
            </span>
          ) : null}
          {(order.relatedCount ?? 0) > 0 ? (
            <span className={cn(badge, statusTone.amber)}>{t('confirmationQueue.customer.relatedCount', { count: order.relatedCount! + 1 })}</span>
          ) : null}
        </div>
        {order.phone2 ? (
          <span
            data-testid="customer-phone2"
            className="ms-auto inline-flex shrink-0 items-center gap-1 font-mono text-body-md text-content-secondary tabular-nums dark:text-content-secondary"
            dir="ltr"
          >
            <Phone className="size-3" aria-hidden />
            {order.phone2}
          </span>
        ) : null}
      </div>
      <AddressCard
        value={toAddressValue(order)}
        requireDelegation={requireDelegation}
        onSave={onSave}
        customerRaw={order.customerAddressRaw}
      />
    </div>
  )
}

function MotionlessCustomerCard({
  order,
  statusLabel,
  statusApi,
  statusToneClass,
  createdAgo,
  attemptLine,
  historyText,
  parcelBadge,
}: {
  order: {
    customerName: string
    id: string
    isLead?: boolean
    leadCampaign?: string | null
    externalNumber?: string | null
    phone?: string
    phoneE164?: string
    attempts?: ConfirmationOrderCard['attempts']
    history: {
      ready?: boolean
      count: number
      delivered?: number
      returned?: number
      refused?: number
      lastCallAt?: string | null
      returnRate?: number
      highRisk?: boolean
      items?: Array<{
        id?: string
        externalNumber?: string | null
        status?: string
        total?: number
        currency?: string
        createdAt?: string
        carrierStatusRaw?: string | null
      }>
    }
    probableDuplicate?: boolean
    phoneOrdersIn48h?: { count: number; others?: Array<{ id: string; externalNumber: string | null }> } | null
    externalChangedAt?: string | null
    relatedCount?: number
    deliveryNotBefore?: string | null
  }
  statusLabel?: string
  statusApi?: OrderStatusApi | string
  statusToneClass?: string
  createdAgo?: string
  attemptLine?: string
  historyText: string
  parcelBadge?: { ready: boolean; label: string; title?: string } | null
}) {
  const { t } = useI18n()
  const api = (statusApi ?? '') as OrderStatusApi
  return (
    <MotionlessCard>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-chart-value leading-6 tracking-tight text-foreground" dir="auto">
            {order.customerName}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-foreground tabular-nums">
              {formatOrderRef(order.externalNumber, order.id)}
            </span>
            {statusLabel && api ? (
              <StatusPill
                label={statusLabel}
                tone={lifecycleTone(api)}
                progress={statusProgress(api)}
                muted={statusMuted(api)}
              />
            ) : statusLabel ? (
              <span className={cn('inline-flex items-center rounded-lg px-1.5 py-0.5 text-badge', statusToneClass)}>
                {statusLabel}
              </span>
            ) : null}
            {order.isLead ? (
              <Badge variant="ai" data-testid="lead-badge">
                <Phone aria-hidden />
                {t('leads.badge', { campaign: order.leadCampaign || '—' })}
              </Badge>
            ) : null}
            {order.deliveryNotBefore ? (
              <Badge variant="info" data-testid="delivery-date-badge">
                {t('scheduledDelivery.badge', { date: shortDate(order.deliveryNotBefore) })}
              </Badge>
            ) : null}
            {parcelBadge ? (
              <Badge variant={parcelBadge.ready ? 'success' : 'warning'} title={parcelBadge.title} data-testid="parcel-badge">
                {parcelBadge.label}
              </Badge>
            ) : null}
            {order.history.count > 0 ? (
              <Badge variant="neutral" title={historyText}>
                {historyText}
              </Badge>
            ) : (
              <Badge variant="neutral">{t('confirmationQueue.customer.new')}</Badge>
            )}
            {createdAgo || attemptLine ? (
              <span className="text-body-sm text-muted-foreground">
                {createdAgo ? `· ${t('confirmationQueue.meta.createdAgo', { ago: createdAgo })}` : null}
                {attemptLine ? ` · ${attemptLine}` : null}
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <CustomerHistoryLine
        order={{
          id: order.id,
          phone: order.phone ?? '',
          phoneE164: order.phoneE164 ?? order.phone ?? '',
          history: {
            ready: order.history.ready,
            count: order.history.count,
            delivered: order.history.delivered,
            returned: order.history.returned,
            refused: order.history.refused,
            lastCallAt: order.history.lastCallAt,
            returnRate: order.history.returnRate ?? 0,
            highRisk: order.history.highRisk ?? false,
            items: (order.history.items ?? []).map((h) => ({
              id: h.id ?? '',
              externalNumber: h.externalNumber ?? null,
              status: h.status ?? '',
              total: Number(h.total ?? 0),
              currency: h.currency ?? 'TND',
              createdAt: h.createdAt ?? '',
              carrierStatusRaw: h.carrierStatusRaw ?? null,
            })),
          },
          attempts: order.attempts,
          probableDuplicate: order.probableDuplicate,
          phoneOrdersIn48h: order.phoneOrdersIn48h
            ? {
                count: order.phoneOrdersIn48h.count,
                others: order.phoneOrdersIn48h.others ?? [],
              }
            : undefined,
        }}
      />
    </MotionlessCard>
  )
}

/** Client header card: 12px 14px padding, same as the other confirmation cards. */
function MotionlessCard({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[12px] border-0 bg-card px-[14px] py-[12px] shadow-card">{children}</div>
  )
}