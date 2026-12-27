import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Check, ChevronRight } from 'lucide-react'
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
  tone: 'good' | 'bad' | 'neutral'
}) {
  return (
    <span
      className={cn(
        // typography-ignore — history chips 11.5
        'inline-flex h-[22px] shrink-0 items-center rounded-full px-2 text-[11.5px] font-medium',
        tone === 'good' && 'bg-success-soft text-success-strong',
        tone === 'bad' && 'bg-critical-soft text-critical-strong',
        tone === 'neutral' && 'bg-fill text-content-secondary',
      )}
    >
      {children}
    </span>
  )
}

type Verdict = 'duplicate' | 'risk' | 'reliable' | 'known' | 'new'

const VERDICT_CLASS: Record<Verdict, string> = {
  duplicate: 'bg-critical-soft text-critical-strong',
  risk: 'bg-caution-soft text-caution-strong',
  reliable: 'bg-success-soft text-success-strong',
  known: 'bg-fill text-content-secondary',
  new: 'bg-info-soft text-info-strong',
}

function VerdictChip({ verdict, children }: { verdict: Verdict; children: string }) {
  return (
    <span
      data-testid="customer-history-verdict"
      data-verdict={verdict}
      className={cn(
        'inline-flex h-[26px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] px-2.5 text-body-sm font-semibold',
        VERDICT_CLASS[verdict],
      )}
    >
      {verdict === 'duplicate' || verdict === 'risk' ? <AlertTriangle className="size-3.5" aria-hidden /> : null}
      {verdict === 'reliable' ? <Check className="size-3.5" aria-hidden /> : null}
      {children}
    </span>
  )
}

function agoLabel(iso: string, t: (key: MessageKey, params?: Record<string, string | number>) => string): string | null {
  const ms = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return null
  const minutes = Math.max(1, Math.round(ms / 60_000))
  return minutes < 60
    ? t('confirmationQueue.history.agoMinutes', { n: minutes })
    : t('confirmationQueue.history.agoHours', { n: Math.round(minutes / 60) })
}

/** Same-number history under the customer identity: one verdict + one sentence (duplicate / risk / reliable / new). */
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

  const bad = returned + refused
  const verdict: Verdict = showDup
    ? 'duplicate'
    : firstContact
      ? 'new'
      : history?.highRisk || (bad > 0 && bad >= delivered)
        ? 'risk'
        : delivered > 0
          ? 'reliable'
          : 'known'

  const lastCallText = lastCall ? t('confirmationQueue.history.lastCallInline', { date: historyDay(lastCall) }) : null
  const lastDelivered = items.find((h) => DELIVERED.has(h.status))
  const dupRef = others[0]
  const dupItem = dupRef ? items.find((h) => h.id === dupRef.id) : undefined
  const dupAgo = dupItem ? agoLabel(dupItem.createdAt, t) : null

  let lead: string | null = null
  let tail: string | null = null
  if (verdict === 'duplicate') {
    lead =
      others.length > 1
        ? t('confirmationQueue.dup.phone48h', { count: order.phoneOrdersIn48h!.count })
        : dupAgo
          ? t('confirmationQueue.history.dupSentence', { ago: dupAgo })
          : t('confirmationQueue.history.dupSentenceNoAge')
    tail = t('confirmationQueue.history.dupCheck')
  } else if (verdict === 'risk') {
    const badText = [returned > 0 ? returnsLabel : '', refused > 0 ? refusedLabel : ''].filter(Boolean).join(' · ')
    lead = badText ? t('confirmationQueue.history.riskSentence', { bad: badText, orders: ordersLabel }) : ordersLabel
    tail = lastCallText ? `· ${lastCallText}` : null
  } else if (verdict === 'reliable') {
    lead =
      delivered === 1
        ? t('confirmationQueue.history.deliveredOrdersOne', { n: delivered })
        : t('confirmationQueue.history.deliveredOrders', { n: delivered })
    tail = lastDelivered ? `· ${t('confirmationQueue.history.lastOn', { date: historyDay(lastDelivered.createdAt) })}` : null
  } else if (verdict === 'known') {
    lead = ordersLabel
    tail = lastCallText ? `· ${lastCallText}` : null
  }

  return (
    <div data-testid="customer-history" className={slotClass}>
      <VerdictChip verdict={verdict}>
        {t(`confirmationQueue.history.verdict.${verdict}` as MessageKey)}
      </VerdictChip>
      <span className="min-w-0 flex-1 truncate text-body-sm text-content-secondary" data-testid="customer-history-sentence">
        {verdict === 'new' ? (
          t('confirmationQueue.history.newSentence')
        ) : (
          <>
            <span className="font-semibold text-foreground">{lead}</span>
            {tail ? ` ${tail}` : null}
          </>
        )}
      </span>
      {verdict === 'duplicate' && dupRef ? (
        <Link
          to={`/app/orders?order=${encodeURIComponent(dupRef.id)}`}
          data-testid="customer-dup-link"
          className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-[7px] border border-critical-soft bg-surface px-2 text-body-xs font-semibold text-critical-strong hover:bg-critical-soft"
        >
          {formatOrderRef(dupRef.externalNumber, dupRef.id)}
          {dupItem ? ` · ${statusLabel(dupItem.status, t)}` : ''}
          {others.length > 1 ? ` (+${others.length - 1})` : ''}
          <ChevronRight className="size-3 rtl:rotate-180" aria-hidden />
        </Link>
      ) : null}
      {verdict === 'risk' || verdict === 'reliable' || verdict === 'known' ? (
        <span className="flex shrink-0 items-center gap-3 whitespace-nowrap text-body-xs text-muted-foreground" data-testid="customer-history-stats">
          <span className="tabular-nums">{t('confirmationQueue.history.ordersShort', { n: previousCount })}</span>
          <span className="tabular-nums text-success-strong">{deliveredLabel}</span>
          {returned > 0 ? <span className="tabular-nums text-critical-strong">{returnsLabel}</span> : null}
          {refused > 0 ? <span className="tabular-nums text-critical-strong">{refusedLabel}</span> : null}
        </span>
      ) : null}
      {items.length > 0 ? (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="shrink-0 whitespace-nowrap text-body-sm font-medium text-info-strong hover:underline"
            >
              {t('confirmationQueue.history.seeHistory')}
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
