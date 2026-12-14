import { useMemo, useState, type ReactNode } from 'react'
import {
  Avatar,
  LIFECYCLE_MUTED,
  LIFECYCLE_PROGRESS,
  StatusPill,
  formatBadgeCount,
  skeletonRootClass,
  SkeletonBar,
  SkeletonText,
} from '@afterlead/ui'
import {
  Box,
  Bot,
  Copy,
  MessageSquare,
  Phone,
  Printer,
  Truck,
  UserRound,
} from 'lucide-react'

import { Button as UiButton } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { confirmationOutcomeLabel } from '@/lib/confirmation-api'
import type {
  ActivityTimelineCounts,
  ActivityTimelineFilter,
  ActivityTimelineItem,
} from '@/lib/activity-timeline-types'
import {
  formatAppDateMedium,
  formatAppDateTimeAt,
  formatAppTime,
} from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import type { OrderStatusApi } from '@/lib/orders-api'
import { cn } from '@/lib/utils'
import { OrderStatusIcon, statusTone } from '@/pages/orders/order-status-visuals'
import { orderStatusText } from '@/lib/stage-label'

const FILTERS_ORDER: ActivityTimelineFilter[] = [
  'all',
  'status',
  'call',
  'shipping',
  'stock',
  'note',
]

function dayKey(iso: string): string {
  return formatAppDateMedium(iso)
}

function dayHeaderLabel(
  iso: string,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const now = new Date()
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startThat = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const diffDays = Math.round((startToday.getTime() - startThat.getTime()) / 86_400_000)
  if (diffDays === 0) return t('activityTimeline.today')
  if (diffDays === 1) return t('activityTimeline.yesterday')
  return dayKey(iso)
}

function StatusBadgeRead({ status }: { status: string }) {
  const { t } = useI18n()
  const api = status as OrderStatusApi
  const label = orderStatusText(api, t)
  const tone = statusTone(api)
  const progress = LIFECYCLE_PROGRESS[api] ?? 'incomplete'
  const muted = LIFECYCLE_MUTED.has(api)
  return <StatusPill label={label} tone={tone} progress={progress} muted={muted} />
}

function EventIcon({ item }: { item: ActivityTimelineItem }) {
  const wrap = (node: ReactNode, className: string) => (
    <span
      className={cn(
        'relative z-[1] grid size-7 shrink-0 place-items-center rounded-full border border-surface-border bg-card text-content-secondary',
        className,
      )}
    >
      {node}
    </span>
  )
  switch (item.icon) {
    case 'phone':
      return wrap(<Phone className="size-3.5" aria-hidden />, 'text-info-strong')
    case 'printer':
      return wrap(<Printer className="size-3.5" aria-hidden />, '')
    case 'truck':
      return wrap(<Truck className="size-3.5" aria-hidden />, '')
    case 'box':
      return wrap(<Box className="size-3.5" aria-hidden />, '')
    case 'note':
      return wrap(<MessageSquare className="size-3.5" aria-hidden />, '')
    case 'carrier':
      return wrap(
        <span className="text-body-xs font-semibold uppercase tracking-tight">
          {item.carrier === 'intigo' ? 'IN' : item.carrier === 'shipper' ? 'SH' : '·'}
        </span>,
        '',
      )
    case 'user':
      return wrap(<UserRound className="size-3.5" aria-hidden />, '')
    case 'status':
    default:
      if (item.toStatus) {
        return (
          <span className="relative z-[1] grid size-7 shrink-0 place-items-center rounded-full border border-surface-border bg-card">
            <OrderStatusIcon status={item.toStatus as OrderStatusApi} className="size-3.5" />
          </span>
        )
      }
      return wrap(<UserRound className="size-3.5" aria-hidden />, '')
  }
}

function Chip({ chip }: { chip: NonNullable<ActivityTimelineItem['chips']>[number] }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="inline-flex max-w-full items-center gap-1 rounded-full border border-surface-border-subtle bg-surface-secondary px-2 py-0.5 text-body-xs text-content hover:bg-surface-secondary/80"
      title={t('activityTimeline.copy')}
      onClick={() => {
        void navigator.clipboard?.writeText(chip.copyValue).then(() => {
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1200)
        })
      }}
    >
      <span className="truncate">{chip.label}</span>
      <Copy className="size-3 shrink-0 opacity-60" aria-hidden />
      <span className="sr-only">{copied ? t('activityTimeline.copied') : t('activityTimeline.copy')}</span>
    </button>
  )
}

function EventSentence({ item }: { item: ActivityTimelineItem }) {
  const { t } = useI18n()
  const count = item.count && item.count > 1 ? item.count : null
  const countSuffix = count ? ` ×${count}` : ''
  const hasActor = Boolean(item.actorName?.trim())

  if (item.kind === 'status_change' && item.toStatus) {
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-body-sm text-content">
        {hasActor ? (
          <>
            <span className="font-medium">{item.actorName}</span>
            <span className="text-content-secondary">{t('activityTimeline.changedStatus')}</span>
          </>
        ) : (
          <span className="text-content-secondary">{t('activityTimeline.statusChangedPassive')}</span>
        )}
        {item.fromStatus ? (
          <>
            <StatusBadgeRead status={item.fromStatus} />
            <span className="text-content-secondary" aria-hidden>
              →
            </span>
          </>
        ) : null}
        <StatusBadgeRead status={item.toStatus} />
        {countSuffix ? <span className="text-content-secondary">{countSuffix}</span> : null}
        {item.sourceUi ? (
          <span className="text-body-xs text-content-secondary">
            {t(`activityTimeline.source.${item.sourceUi}` as MessageKey)}
          </span>
        ) : null}
      </div>
    )
  }

  if (item.kind === 'call') {
    const attempt = item.summaryParams.attempt
    const duration = item.summaryParams.duration
    const outcome = String(item.summaryParams.outcome ?? '')
    const safeOutcome = confirmationOutcomeLabel(outcome, t)
    const vars = {
      outcome: safeOutcome,
      attempt: attempt != null ? String(attempt) : '—',
      duration: String(duration ?? ''),
    }
    return (
      <p className="text-body-sm text-content">
        {hasActor ? (
          <>
            <span className="font-medium">{item.actorName}</span>
            {' '}
            {duration
              ? t('activityTimeline.callSentenceDuration', vars)
              : t('activityTimeline.callSentence', vars)}
          </>
        ) : duration ? (
          t('activityTimeline.callSentenceDurationPassive', vars)
        ) : (
          t('activityTimeline.callSentencePassive', vars)
        )}
        {countSuffix}
      </p>
    )
  }

  if (item.kind === 'note') {
    return (
      <div className="space-y-1">
        <p className="text-body-sm text-content">
          {hasActor ? (
            <>
              <span className="font-medium">{item.actorName}</span>
              {' '}
              {t('activityTimeline.addedNote')}
            </>
          ) : (
            t('activityTimeline.noteAddedPassive')
          )}
          {countSuffix}
        </p>
        {item.noteBody ? (
          <p className="rounded-lg bg-surface-secondary px-2.5 py-2 text-body-sm text-content whitespace-pre-wrap">
            {item.noteBody}
          </p>
        ) : null}
      </div>
    )
  }

  if (item.kind === 'label_printed') {
    return (
      <p className="text-body-sm text-content">
        {hasActor ? (
          <>
            <span className="font-medium">{item.actorName}</span>
            {' '}
            {t('activityTimeline.printedLabel')}
          </>
        ) : (
          t('activityTimeline.labelPrintedPassive')
        )}
        {countSuffix}
      </p>
    )
  }

  if (item.kind === 'manifest') {
    return (
      <p className="text-body-sm text-content">
        {hasActor ? (
          <>
            <span className="font-medium">{item.actorName}</span>
            {' '}
            {t('activityTimeline.addedToManifest')}
          </>
        ) : (
          t('activityTimeline.manifestPassive')
        )}
        {countSuffix}
      </p>
    )
  }

  // Generic / shipping / stock / HR — use i18n summaryKey when available.
  const key = item.summaryKey as MessageKey
  let sentence: string
  try {
    sentence = t(key, {
      ...Object.fromEntries(
        Object.entries(item.summaryParams).map(([k, v]) => [k, v == null ? '' : String(v)]),
      ),
      count: count ?? 1,
    })
    if (sentence === key || sentence.startsWith('orderDrawer.timeline.') || sentence.startsWith('hr.employees.activity.')) {
      sentence = item.fallback
    }
  } catch {
    sentence = item.fallback
  }

  return (
    <p className="text-body-sm text-content">
      {sentence}
      {countSuffix && !sentence.includes('×') ? countSuffix : null}
    </p>
  )
}

export function ActivityTimelineSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div aria-busy="true" className={cn(skeletonRootClass, 'space-y-4')}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex gap-3">
          <SkeletonBar className="!h-7 !w-7 !rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <SkeletonText className="!h-3 w-3/4" />
            <SkeletonText className="!h-2.5 w-1/2" />
          </div>
          <SkeletonBar className="!h-3 !w-10" />
        </div>
      ))}
    </div>
  )
}

export function ActivityTimeline({
  items,
  counts,
  filter,
  onFilterChange,
  filters = FILTERS_ORDER,
  loading,
  loadingMore,
  hasMore,
  onLoadMore,
  composer,
  emptyKey,
}: {
  items: ActivityTimelineItem[]
  counts?: ActivityTimelineCounts
  filter: ActivityTimelineFilter
  onFilterChange: (f: ActivityTimelineFilter) => void
  filters?: ActivityTimelineFilter[]
  loading?: boolean
  loadingMore?: boolean
  hasMore?: boolean
  onLoadMore?: () => void
  composer?: {
    value: string
    onChange: (v: string) => void
    onSubmit: () => void
    pending?: boolean
    disabled?: boolean
  } | null
  emptyKey?: MessageKey
}) {
  const { t } = useI18n()
  const [noteFocus, setNoteFocus] = useState(false)

  const groups = useMemo(() => {
    const map = new Map<string, ActivityTimelineItem[]>()
    for (const item of items) {
      const key = dayKey(item.at)
      const list = map.get(key) ?? []
      list.push(item)
      map.set(key, list)
    }
    return [...map.entries()]
  }, [items])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {composer ? (
        <div className="rounded-xl border border-surface-border-subtle bg-card p-3">
          <label className="mb-1.5 block text-body-xs font-medium text-content">
            {t('activityTimeline.addNote')}
          </label>
          <textarea
            value={composer.value}
            disabled={composer.disabled || composer.pending}
            onChange={(e) => composer.onChange(e.target.value)}
            onFocus={() => setNoteFocus(true)}
            onBlur={() => setNoteFocus(false)}
            rows={noteFocus || composer.value ? 3 : 2}
            placeholder={t('activityTimeline.addNotePh')}
            className="min-h-14 w-full resize-none rounded-lg bg-surface-secondary px-2.5 py-2 text-body-sm text-content outline-none placeholder:text-content-secondary focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
          />
          <div className="mt-2 flex justify-end">
            <UiButton
              type="button"
              size="sm"
              className="rounded-full"
              disabled={composer.pending || !composer.value.trim() || composer.disabled}
              onClick={composer.onSubmit}
            >
              {t('activityTimeline.send')}
            </UiButton>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1.5">
        {filters.map((f) => {
          const count = counts?.[f]
          const badge = formatBadgeCount(count)
          const active = filter === f
          return (
            <button
              key={f}
              type="button"
              onClick={() => onFilterChange(f)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-body-xs font-medium transition-colors',
                active
                  ? 'border-primary/40 bg-primary/10 text-content'
                  : 'border-surface-border-subtle bg-card text-content-secondary hover:text-content',
              )}
            >
              {t(`activityTimeline.filter.${f}` as MessageKey)}
              {badge ? (
                <span
                  className={cn(
                    'rounded-full px-1.5 text-body-xs tabular-nums',
                    active ? 'bg-primary/15' : 'bg-surface-secondary',
                  )}
                  title={count != null ? String(count) : undefined}
                >
                  {badge}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <ActivityTimelineSkeleton />
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-body-sm text-content-secondary">
            {t(emptyKey ?? (`activityTimeline.empty.${filter}` as MessageKey))}
          </p>
        ) : (
          <div className="space-y-5">
            {groups.map(([day, dayItems]) => (
              <section key={day} className="space-y-3">
                <h4 className="text-body-xs font-semibold uppercase tracking-wide text-content-secondary">
                  {dayHeaderLabel(dayItems[0]!.at, t)}
                </h4>
                <ol className="relative space-y-0 ps-0">
                  {dayItems.map((item, i) => (
                    <li key={item.id} className="relative flex gap-3 pb-4 last:pb-0">
                      {i < dayItems.length - 1 ? (
                        <span
                          aria-hidden
                          className="absolute start-[13px] top-7 bottom-0 w-px bg-surface-border-subtle"
                        />
                      ) : null}
                      <EventIcon item={item} />
                      <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <EventSentence item={item} />
                            {item.stockLines && item.stockLines.length > 0 ? (
                              <ul className="space-y-0.5 text-body-xs text-content-secondary">
                                {item.stockLines.map((s, si) => (
                                  <li key={si}>
                                    {s.qty > 0 ? `+${s.qty}` : s.qty} {s.label}
                                    {s.warehouse ? ` · ${s.warehouse}` : ''}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                            {item.chips && item.chips.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {item.chips.map((c) => (
                                  <Chip key={`${c.kind}:${c.copyValue}`} chip={c} />
                                ))}
                              </div>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {item.actorName?.trim() ? (
                              <Avatar name={item.actorName} size="sm" className="!size-6" />
                            ) : (
                              <span
                                className="grid size-6 shrink-0 place-items-center rounded-full border border-surface-border-subtle bg-surface-secondary text-content-secondary"
                                title={t('activityTimeline.source.system')}
                              >
                                <Bot className="size-3.5" aria-hidden />
                                <span className="sr-only">{t('activityTimeline.source.system')}</span>
                              </span>
                            )}
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <time
                                  dateTime={item.at}
                                  className="tabular-nums text-body-xs text-content-secondary"
                                >
                                  {formatAppTime(item.at)}
                                </time>
                              </TooltipTrigger>
                              <TooltipContent>{formatAppDateTimeAt(item.at)}</TooltipContent>
                            </Tooltip>
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
            {hasMore && onLoadMore ? (
              <div className="flex justify-center pt-1">
                <UiButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="rounded-full"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                >
                  {t('activityTimeline.seeMore')}
                </UiButton>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  )
}
