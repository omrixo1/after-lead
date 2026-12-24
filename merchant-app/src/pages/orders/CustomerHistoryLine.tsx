import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import { SkeletonBar } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { ConfirmationOrderCard } from '@/lib/confirmation-api'
import { currentAppDateLocale, TUNIS_TIME_ZONE } from '@/lib/date-format'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { formatMoney } from '@/lib/money'
import { fetchOrderPhoneStats } from '@/lib/orders-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { dateFormatter } from '@afterlead/shared'

const DELIVERED = new Set(['DELIVERED', 'PAID', 'PARTIALLY_DELIVERED'])
const RETURNED = new Set(['RETURNED', 'RETURN_IN_TRANSIT'])
const REFUSED = new Set(['CANCELLED'])

function historyDay(iso: string): string {
  try {
    return dateFormatter(currentAppDateLocale(), {
      timeZone: TUNIS_TIME_ZONE,
      day: '2-digit',
      month: 'short',
    }).format(new Date(iso))
  } catch {
    return iso.slice(0, 10)
  }
}

function statusLabel(status: string, t: (key: MessageKey) => string): string {
  return (t(`workflow.status.${status}` as MessageKey) as string | undefined) ?? status
}

function countFromItems(
  items: ConfirmationOrderCard['history']['items'],
  set: Set<string>,
): number {
  return items.filter((h) => set.has(h.status)).length
}

function Chip({
  children,
  tone,
}: {
  children: string
  tone: 'good' | 'bad' | 'muted' | 'neutral' | 'dup'
}) {
  return (
    <span
      className={cn(
        // typography-ignore — history chips 11.5
        'inline-flex h-[22px] shrink-0 items-center rounded-full px-2 text-[11.5px] font-medium',
        tone === 'good' && 'bg-success-soft text-success-strong',
        tone === 'bad' && 'bg-critical-soft text-critical-strong',
        tone === 'muted' && 'bg-fill text-muted-foreground',
        tone === 'neutral' && 'bg-fill text-content-secondary',
        tone === 'dup' && 'bg-critical-strong font-semibold text-on-inverse',
      )}
    >
      {children}
    </span>
  )
}

/** One line of same-number history under the customer identity. Duplicate / 48 h alerts share this slot. */
export function CustomerHistoryLine({
  order,
}: {
  order: Pick<
    ConfirmationOrderCard,
    'id' | 'phone' | 'phoneE164' | 'history' | 'attempts' | 'probableDuplicate' | 'phoneOrdersIn48h'
  >
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const phone = order.phoneE164 || order.phone
  const statsQ = useQuery({
    queryKey: scope && phone ? queryKeys.orders.phoneStats(scope, phone) : ['orders', 'phoneStats', 'off'],
    queryFn: () => fetchOrderPhoneStats(token!, phone),
    enabled: Boolean(token && scope && phone),
    staleTime: 30_000,
    retry: false,
  })

  const history = order.history
  const items = history?.items ?? []
  const pending =
    history?.ready === false ||
    (history?.ready !== true && items.length === 0 && (history?.count ?? 0) === 0 && statsQ.isFetching)

  const slotClass =
    'mt-2.5 flex h-[32px] min-h-[32px] min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto border-t border-dashed border-surface-border-subtle pt-2.5'

  if (pending) {
    return (
      <div data-testid="customer-history" className={slotClass}>
        <SkeletonBar width={280} className="max-w-full" />
      </div>
    )
  }

  const stats = statsQ.data
  // phoneStats counts every order of the number, including this one. Previous orders = same-number history.
  const previousCount = history?.count ?? Math.max(0, (stats?.orders ?? 1) - 1)
  const delivered = history?.delivered ?? countFromItems(items, DELIVERED)
  const returned = history?.returned ?? (stats ? Math.max(0, stats.returns) : countFromItems(items, RETURNED))
  const refused = history?.refused ?? countFromItems(items, REFUSED)
  const lastCall = history?.lastCallAt ?? order.attempts?.[0]?.createdAt ?? null
  const firstContact = previousCount === 0 && items.length === 0
  const others = order.phoneOrdersIn48h?.others ?? []
  const phone48h = (order.phoneOrdersIn48h?.count ?? 0) > 1
  const showDup = Boolean(order.probableDuplicate) || phone48h
  const refs = others.slice(0, 4)

  const ordersLabel =
    previousCount === 1
      ? t('confirmationQueue.history.ordersOne', { n: previousCount })
      : t('confirmationQueue.history.orders', { n: previousCount })
  const deliveredLabel =
    delivered === 1
      ? t('confirmationQueue.history.deliveredOne', { n: delivered })
      : t('confirmationQueue.history.delivered', { n: delivered })
  const returnsLabel =
    returned === 1
      ? t('confirmationQueue.history.returnsOne', { n: returned })
      : t('confirmationQueue.history.returns', { n: returned })
  const refusedLabel =
    refused === 1
      ? t('confirmationQueue.history.refusedOne', { n: refused })
      : t('confirmationQueue.history.refused', { n: refused })

  return (
    <div data-testid="customer-history" className={slotClass}>
      <span className="shrink-0 text-body-sm font-semibold text-foreground">{t('confirmationQueue.history.toggle')}</span>
      {firstContact ? (
        <Chip tone="muted">{t('confirmationQueue.history.firstContactShort')}</Chip>
      ) : (
        <>
          <span className="shrink-0 text-body-sm text-muted-foreground">{t('confirmationQueue.history.sameNumber')}</span>
          <Chip tone="neutral">{ordersLabel}</Chip>
          <Chip tone="good">{deliveredLabel}</Chip>
          <Chip tone="bad">{returnsLabel}</Chip>
          <Chip tone="bad">{refusedLabel}</Chip>
          <Chip tone="neutral">
            {lastCall
              ? t('confirmationQueue.history.lastCall', { date: historyDay(lastCall) })
              : t('confirmationQueue.history.lastCallNone')}
          </Chip>
        </>
      )}
      {showDup ? (
        <>
          {phone48h ? (
            <span
              data-testid="customer-dup-48h"
              // typography-ignore — history chips 11.5
              className="inline-flex h-[22px] shrink-0 items-center gap-1 rounded-full bg-critical-strong px-2 text-[11.5px] font-semibold text-on-inverse"
            >
              <span>
                {t('confirmationQueue.dup.phone48hChip', { count: order.phoneOrdersIn48h!.count })}
              </span>
              {refs.map((o) => (
                <span key={o.id} className="inline-flex items-center gap-1">
                  <span aria-hidden>·</span>
                  <Link
                    to={`/app/orders?order=${encodeURIComponent(o.id)}`}
                    className="underline underline-offset-2"
                  >
                    {formatOrderRef(o.externalNumber, o.id)}
                  </Link>
                </span>
              ))}
              {others.length > 4 ? <span>{`(+${others.length - 4})`}</span> : null}
            </span>
          ) : null}
          <span data-testid="customer-dup-probable">
            <Chip tone="dup">{t('orderDrawer.probableDuplicate')}</Chip>
          </span>
        </>
      ) : null}
      {items.length > 0 ? (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="ms-auto shrink-0 text-body-sm font-medium text-info-strong hover:underline"
            >
              {t('confirmationQueue.history.seeAll')}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[340px] p-3">
            <p className="mb-2 text-body-sm font-semibold text-foreground">
              {t('confirmationQueue.history.previous')}
            </p>
            <ul className="flex max-h-[280px] flex-col gap-1.5 overflow-y-auto">
              {items.map((h) => {
                const tone = DELIVERED.has(h.status) ? 'good' : RETURNED.has(h.status) || REFUSED.has(h.status) ? 'bad' : 'neutral'
                return (
                  <li key={h.id} className="flex min-w-0 items-center gap-2 text-body-sm">
                    <span className="shrink-0 font-medium tabular-nums">{formatOrderRef(h.externalNumber, h.id)}</span>
                    <span className="shrink-0 text-muted-foreground">{historyDay(h.createdAt)}</span>
                    <Chip tone={tone}>{statusLabel(h.status, t)}</Chip>
                    <span className="ms-auto shrink-0 tabular-nums">{formatMoney(h.total, h.currency)}</span>
                    <span className="min-w-0 truncate text-muted-foreground">
                      {h.carrierStatusRaw?.trim() || statusLabel(h.status, t)}
                    </span>
                  </li>
                )
              })}
            </ul>
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  )
}
