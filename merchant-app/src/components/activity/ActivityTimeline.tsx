import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Avatar,
  formatBadgeCount,
  skeletonRootClass,
  SkeletonBar,
  SkeletonText,
  softTone,
} from '@afterlead/ui'
import { ChevronDown, Copy } from 'lucide-react'

import { Button as UiButton } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { OutcomeDot } from '@/components/confirmation/OutcomeChip'
import { confirmationOutcomeLabel } from '@/lib/confirmation-api'
import { historyReasonLabel, historyWhoPhrase } from '@/lib/order-cancel-meta'
import type {
  ActivityTimelineChip,
  ActivityTimelineCounts,
  ActivityTimelineFilter,
  ActivityTimelineItem,
} from '@/lib/activity-timeline-types'
import {
  currentAppDateLocale,
  formatAppDateMedium,
  formatAppDateTimeAt,
  formatAppTime,
} from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import type { OrderStatusApi } from '@/lib/orders-api'
import { cn } from '@/lib/utils'
import { statusTone } from '@/pages/orders/order-status-visuals'
import { orderStatusText } from '@/lib/stage-label'

const FILTERS_ORDER: ActivityTimelineFilter[] = [
  'all',
  'status',
  'call',
  'shipping',
  'stock',
  'note',
]

/** Statuses that read well as a short past participle / verb phrase. */
const STATUS_VERB_KEYS: Partial<Record<OrderStatusApi, MessageKey>> = {
  PENDING: 'activityTimeline.statusVerb.PENDING',
  CONFIRMED: 'activityTimeline.statusVerb.CONFIRMED',
  AWAITING_STOCK: 'activityTimeline.statusVerb.AWAITING_STOCK',
  AWAITING_PARCEL: 'activityTimeline.statusVerb.AWAITING_PARCEL',
  PACKING: 'activityTimeline.statusVerb.PACKING',
  READY_TO_SHIP: 'activityTimeline.statusVerb.READY_TO_SHIP',
  SHIPPED: 'activityTimeline.statusVerb.SHIPPED',
  OUT_FOR_DELIVERY: 'activityTimeline.statusVerb.OUT_FOR_DELIVERY',
  DELIVERED: 'activityTimeline.statusVerb.DELIVERED',
  CANCELLED: 'activityTimeline.statusVerb.CANCELLED',
  RETURNED: 'activityTimeline.statusVerb.RETURNED',
  UNREACHABLE: 'activityTimeline.statusVerb.UNREACHABLE',
  ON_HOLD: 'activityTimeline.statusVerb.ON_HOLD',
  POSTPONED: 'activityTimeline.statusVerb.POSTPONED',
}

function dayKey(iso: string): string {
  return formatAppDateMedium(iso)
}

function formatDayLong(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString(currentAppDateLocale(), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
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
  return formatDayLong(iso)
}

function EventDot({ item }: { item: ActivityTimelineItem }) {
  if (item.kind === 'status_change' && item.toStatus) {
    const tone = softTone[statusTone(item.toStatus as OrderStatusApi)].dot
    return (
      <span
        aria-hidden
        className={cn('absolute start-[7px] top-[6px] z-[1] size-2 rounded-full', tone)}
      />
    )
  }
  if (item.kind === 'call') {
    return (
      <OutcomeDot
        outcome={String(item.summaryParams.outcome ?? '')}
        className="absolute start-[7px] top-[6px] z-[1]"
      />
    )
  }
  return (
    <span
      aria-hidden
      className="absolute start-[7px] top-[6px] z-[1] size-2 rounded-full bg-neutral-strong/40 dark:bg-neutral-strong/50"
    />
  )
}

function InlineCodeChip({ chip }: { chip: ActivityTimelineChip }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard?.writeText(chip.copyValue).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    })
  }

  const body = (
    <span className="font-mono text-body-sm tabular-nums text-content underline-offset-2 group-hover/code:underline">
      {chip.label}
    </span>
  )

  if (chip.kind === 'manifest') {
    return (
      <span className="group/code inline-flex max-w-full items-center gap-1 align-baseline">
        <Link
          to={`/app/orders/expedition?manifest=${encodeURIComponent(chip.copyValue)}`}
          className="min-w-0 truncate text-content"
          onClick={(e) => e.stopPropagation()}
        >
          {body}
        </Link>
        <button
          type="button"
          className="inline-flex size-5 shrink-0 items-center justify-center rounded-md text-content-secondary opacity-0 transition-opacity group-hover/code:opacity-100 focus-visible:opacity-100 hover:bg-fill-hover hover:text-content"
          title={t('activityTimeline.copy')}
          aria-label={t('activityTimeline.copy')}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            copy()
          }}
        >
          <Copy className="size-3" aria-hidden />
        </button>
        <span className="sr-only">{copied ? t('activityTimeline.copied') : null}</span>
      </span>
    )
  }

  return (
    <span className="group/code inline-flex max-w-full items-center gap-1 align-baseline">
      <button
        type="button"
        className="min-w-0 truncate text-start text-content"
        title={t('activityTimeline.copy')}
        onClick={(e) => {
          e.stopPropagation()
          copy()
        }}
      >
        {body}
      </button>
      <button
        type="button"
        className="inline-flex size-5 shrink-0 items-center justify-center rounded-md text-content-secondary opacity-0 transition-opacity group-hover/code:opacity-100 focus-visible:opacity-100 hover:bg-fill-hover hover:text-content"
        title={t('activityTimeline.copy')}
        aria-label={t('activityTimeline.copy')}
        onClick={(e) => {
          e.stopPropagation()
          copy()
        }}
      >
        <Copy className="size-3" aria-hidden />
      </button>
      <span className="sr-only">{copied ? t('activityTimeline.copied') : null}</span>
    </span>
  )
}

function statusVerb(
  status: string,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  fromStatus?: string | null,
): string {
  const api = status as OrderStatusApi
  // Only the real creation event may say « Créée »; a later return to PENDING is a reopen.
  if (api === 'PENDING' && fromStatus) {
    const reopen = t('activityTimeline.statusVerb.PENDING_REOPEN')
    if (reopen !== 'activityTimeline.statusVerb.PENDING_REOPEN') return reopen
  }
  const key = STATUS_VERB_KEYS[api]
  if (key) {
    const v = t(key)
    if (v !== key) return v
  }
  return t('activityTimeline.statusVerb.generic', { status: orderStatusText(api, t) })
}

function itemHasDetails(item: ActivityTimelineItem): boolean {
  if (item.kind === 'call' && (item.noteBody || item.summaryParams.duration || item.summaryParams.callbackAt)) {
    return true
  }
  if (item.kind === 'label_printed' && item.count && item.count > 1) return true
  // fromStatus alone is already on the sentence title — do not show an empty « Détails ».
  if (item.kind !== 'note' && item.noteBody) return true
  return false
}

function EventDetails({ item }: { item: ActivityTimelineItem }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  if (!itemHasDetails(item)) return null

  return (
    <div className="mt-1">
      <button
        type="button"
        className="inline-flex items-center gap-0.5 text-body-xs font-medium text-content-secondary hover:text-content"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {t('activityTimeline.details')}
        <ChevronDown
          className={cn('size-3.5 transition-transform duration-[120ms]', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open ? (
        <div className="mt-1.5 rounded-lg bg-surface-secondary px-2.5 py-2 text-body-xs text-content-secondary">
          {item.kind === 'call' && item.summaryParams.duration ? (
            <p>{t('activityTimeline.detail.duration', { duration: String(item.summaryParams.duration) })}</p>
          ) : null}
          {item.kind === 'call' && item.summaryParams.callbackAt ? (
            <p>
              {t('activityTimeline.detail.callback', {
                at: formatAppDateTimeAt(String(item.summaryParams.callbackAt)),
              })}
            </p>
          ) : null}
          {item.kind === 'label_printed' && item.count && item.count > 1 ? (
            <p>{t('activityTimeline.detail.printCount', { count: item.count })}</p>
          ) : null}
          {item.noteBody ? <p className="whitespace-pre-wrap text-content">{item.noteBody}</p> : null}
        </div>
      ) : null}
    </div>
  )
}

function EventSentence({ item }: { item: ActivityTimelineItem }) {
  const { t } = useI18n()
  const count = item.count && item.count > 1 ? item.count : null
  const countSuffix = count ? ` ×${count}` : ''
  const actor = item.actorName?.trim() || null

  if (
    item.kind === 'status_change' &&
    (item.summaryKey === 'orderDrawer.timeline.originLead' ||
      item.summaryKey === 'orderDrawer.timeline.originManual' ||
      item.summaryKey === 'orderDrawer.timeline.originShopify' ||
      item.summaryKey === 'orderDrawer.timeline.originChannel')
  ) {
    const params = Object.fromEntries(
      Object.entries(item.summaryParams).map(([k, v]) => [k, v == null ? '' : String(v)]),
    )
    if (
      (item.summaryKey === 'orderDrawer.timeline.originLead' ||
        item.summaryKey === 'orderDrawer.timeline.originManual') &&
      !params.name
    ) {
      params.name = t('orders.deletedMember')
    }
    if (params.when) {
      const d = new Date(params.when)
      if (!Number.isNaN(d.getTime())) params.when = formatAppDateTimeAt(d)
    }
    if (item.summaryKey === 'orderDrawer.timeline.originShopify' && !params.shop) params.shop = 'Shopify'
    if (item.summaryKey === 'orderDrawer.timeline.originChannel' && !params.shop) {
      params.shop = t('activityTimeline.who.system')
    }
    const key = item.summaryKey as MessageKey
    let sentence = t(key, params)
    if (sentence === key || sentence.startsWith('orderDrawer.timeline.')) sentence = item.fallback
    return <p className="text-body-md text-content">{sentence}</p>
  }

  if (item.kind === 'status_change' && item.toStatus) {
    const verb = statusVerb(item.toStatus, t, item.fromStatus)
    const title =
      item.fromStatus
        ? t('activityTimeline.previousStatus', {
            status: orderStatusText(item.fromStatus, t),
          })
        : undefined
    const who = historyWhoPhrase(
      {
        whoKind: typeof item.summaryParams.whoKind === 'string' ? item.summaryParams.whoKind : actor ? 'member' : 'system',
        actorName: actor,
        rule: typeof item.summaryParams.rule === 'string' ? item.summaryParams.rule : null,
        toStatus: item.toStatus,
      },
      t,
    )
    const reason = historyReasonLabel(
      typeof item.summaryParams.reason === 'string' ? item.summaryParams.reason : null,
      t,
    )
    const time = formatAppTime(item.at)
    const text = [verb, who, time, reason].filter(Boolean).join(' · ')
    return (
      <p className="text-body-md text-content" title={title}>
        {text}
        {countSuffix}
      </p>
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
      actor: actor ?? t('activityTimeline.someone'),
    }
    return (
      <p className="text-body-md text-content">
        {actor
          ? duration
            ? t('activityTimeline.callSentenceDuration', vars)
            : t('activityTimeline.callSentence', vars)
          : duration
            ? t('activityTimeline.callSentenceDurationPassive', vars)
            : t('activityTimeline.callSentencePassive', vars)}
        {countSuffix}
      </p>
    )
  }

  if (item.kind === 'note') {
    return (
      <div className="space-y-1">
        <p className="text-body-md text-content">
          {actor
            ? t('activityTimeline.noteSentence', { actor })
            : t('activityTimeline.noteAddedPassive')}
          {countSuffix}
        </p>
        {item.noteBody ? (
          <p className="rounded-lg bg-surface-secondary px-2.5 py-2 text-body-md text-content whitespace-pre-wrap">
            {item.noteBody}
          </p>
        ) : null}
      </div>
    )
  }

  if (item.kind === 'label_printed') {
    if (count && count > 1) {
      return (
        <p className="text-body-md text-content">
          {actor
            ? t('activityTimeline.labelPrintedByTimes', { actor, count })
            : t('activityTimeline.labelPrintedTimes', { count })}
        </p>
      )
    }
    return (
      <p className="text-body-md text-content">
        {actor ? t('activityTimeline.labelPrintedBy', { actor }) : t('activityTimeline.labelPrintedPassive')}
      </p>
    )
  }

  if (item.kind === 'manifest') {
    const codeChip = item.chips?.find((c) => c.kind === 'manifest')
    return (
      <p className="text-body-md text-content">
        {actor ? (
          <>
            {t('activityTimeline.manifestBy', { actor })}
            {codeChip ? (
              <>
                {' '}
                <InlineCodeChip chip={codeChip} />
              </>
            ) : null}
          </>
        ) : (
          <>
            {t('activityTimeline.manifestPassive')}
            {codeChip ? (
              <>
                {' '}
                <InlineCodeChip chip={codeChip} />
              </>
            ) : null}
          </>
        )}
        {countSuffix}
      </p>
    )
  }

  if (item.kind === 'synced') {
    const tracking = item.chips?.find((c) => c.kind === 'tracking')
    return (
      <p className="text-body-md text-content">
        {t('activityTimeline.syncedPassive')}
        {tracking ? (
          <>
            {' · '}
            {t('activityTimeline.trackingPrefix')}{' '}
            <InlineCodeChip chip={tracking} />
          </>
        ) : null}
      </p>
    )
  }

  if (item.kind === 'order_edit') {
    const reason =
      historyReasonLabel(typeof item.summaryParams.reason === 'string' ? item.summaryParams.reason : null, t) ||
      item.fallback
    const who = historyWhoPhrase(
      {
        whoKind: typeof item.summaryParams.whoKind === 'string' ? item.summaryParams.whoKind : actor ? 'member' : 'system',
        actorName: actor,
        rule: typeof item.summaryParams.rule === 'string' ? item.summaryParams.rule : null,
      },
      t,
    )
    return (
      <p className="text-body-md text-content">
        {[reason, who, formatAppTime(item.at)].filter(Boolean).join(' · ')}
      </p>
    )
  }

  // Generic / shipping / stock / HR — use i18n summaryKey when available.
  const key = item.summaryKey as MessageKey
  let sentence: string
  try {
    const params = Object.fromEntries(
      Object.entries(item.summaryParams).map(([k, v]) => [k, v == null ? '' : String(v)]),
    )
    if (
      (key === 'orderDrawer.timeline.originLead' || key === 'orderDrawer.timeline.originManual') &&
      !params.name
    ) {
      params.name = t('orders.deletedMember')
    }
    if (
      (key === 'orderDrawer.timeline.originLead' || key === 'orderDrawer.timeline.originManual') &&
      params.when
    ) {
      const d = new Date(params.when)
      if (!Number.isNaN(d.getTime())) params.when = formatAppDateTimeAt(d)
    }
    sentence = t(key, {
      ...params,
      count: count ?? 1,
    })
    if (
      sentence === key ||
      sentence.startsWith('orderDrawer.timeline.') ||
      sentence.startsWith('hr.employees.activity.')
    ) {
      sentence = item.fallback
    }
  } catch {
    sentence = item.fallback
  }

  return (
    <p className="text-body-md text-content">
      {sentence}
      {countSuffix && !sentence.includes('×') ? countSuffix : null}
      {item.chips && item.chips.length > 0 ? (
        <>
          {' '}
          {item.chips.map((c) => (
            <InlineCodeChip key={`${c.kind}:${c.copyValue}`} chip={c} />
          ))}
        </>
      ) : null}
    </p>
  )
}

export function ActivityTimelineSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div aria-busy="true" className={cn(skeletonRootClass, 'space-y-4')}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex gap-3 ps-6">
          <SkeletonBar className="!absolute !start-[7px] !h-2 !w-2 !rounded-full" />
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

function NoteComposer({
  value,
  onChange,
  onSubmit,
  pending,
  disabled,
  avatarName,
}: {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  pending?: boolean
  disabled?: boolean
  avatarName?: string
}) {
  const { t } = useI18n()
  const [focused, setFocused] = useState(false)
  const hasText = Boolean(value.trim())
  const expanded = focused || hasText

  return (
    <div className="rounded-xl border border-surface-border-subtle bg-card p-3">
      <div className="flex items-start gap-2.5">
        <Avatar name={avatarName || t('activityTimeline.someone')} size="sm" className="!size-7 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex items-end gap-2">
            <textarea
              value={value}
              disabled={disabled || pending}
              onChange={(e) => onChange(e.target.value)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              rows={expanded ? 3 : 1}
              placeholder={t('activityTimeline.addNotePh')}
              className={cn(
                'min-h-[28px] w-full resize-none rounded-lg bg-transparent px-0 py-1 text-body-md text-content outline-none placeholder:text-content-secondary focus-visible:ring-0 disabled:opacity-50',
                !expanded && 'overflow-hidden whitespace-nowrap',
              )}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && hasText && !pending && !disabled) {
                  e.preventDefault()
                  onSubmit()
                }
              }}
            />
            {hasText ? (
              <UiButton
                type="button"
                size="sm"
                className="mb-0.5 h-7 shrink-0 rounded-full px-3"
                disabled={pending || disabled}
                onClick={onSubmit}
              >
                {t('activityTimeline.publish')}
              </UiButton>
            ) : null}
          </div>
          <p className="mt-0.5 text-body-xs text-content-secondary">{t('activityTimeline.noteHint')}</p>
        </div>
      </div>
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
    avatarName?: string
  } | null
  emptyKey?: MessageKey
}) {
  const { t } = useI18n()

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

  const visibleFilters = filters.filter((f) => {
    if (f === 'all' || f === 'hr') return true
    return (counts?.[f] ?? 0) > 0
  })

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {composer ? (
        <NoteComposer
          value={composer.value}
          onChange={composer.onChange}
          onSubmit={composer.onSubmit}
          pending={composer.pending}
          disabled={composer.disabled}
          avatarName={composer.avatarName}
        />
      ) : null}

      {visibleFilters.length > 1 || filters.includes('hr') ? (
        <div className="flex flex-wrap gap-1.5">
          {visibleFilters.map((f) => {
            const count = counts?.[f]
            const badge = formatBadgeCount(count)
            const active = filter === f
            return (
              <button
                key={f}
                type="button"
                onClick={() => onFilterChange(f)}
                className={cn(
                  'inline-flex h-[26px] items-center gap-1.5 rounded-full border px-2.5 text-body-xs font-medium transition-colors',
                  active
                    ? 'border-primary/40 bg-primary/10 text-content'
                    : 'border-surface-border-subtle bg-transparent text-content-secondary hover:text-content',
                )}
              >
                {t(`activityTimeline.filter.${f}` as MessageKey)}
                {badge ? (
                  <span
                    className="text-body-xs tabular-nums text-content-secondary"
                    title={count != null ? String(count) : undefined}
                  >
                    {badge}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <ActivityTimelineSkeleton />
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-body-sm text-content-secondary">
            {t(emptyKey ?? (`activityTimeline.empty.${filter}` as MessageKey))}
          </p>
        ) : (
          <div className="relative">
            {/* Continuous spine — day labels punch a gap via their background. */}
            <span
              aria-hidden
              className="pointer-events-none absolute start-[11px] top-2 bottom-2 w-px bg-surface-border-subtle"
            />
            {groups.map(([day, dayItems], gi) => (
              <section key={day} className={cn(gi > 0 && 'mt-6')}>
                <h4 className="relative z-[1] mb-4 inline-block bg-surface-secondary pe-2 text-body-xs font-semibold text-content-secondary">
                  {dayHeaderLabel(dayItems[0]!.at, t)}
                </h4>
                <ol className="relative space-y-0">
                  {dayItems.map((item) => (
                    <li key={item.id} className="relative flex gap-3 pb-4 last:pb-0">
                      <EventDot item={item} />
                      <div className="min-w-0 flex-1 ps-6">
                        <div className="flex items-start gap-3">
                          <div className="min-w-0 flex-1">
                            <EventSentence item={item} />
                            {item.stockLines && item.stockLines.length > 0 ? (
                              <ul className="mt-0.5 space-y-0.5 text-body-xs text-content-secondary">
                                {item.stockLines.map((s, si) => (
                                  <li key={si}>
                                    {s.qty > 0 ? `+${s.qty}` : s.qty} {s.label}
                                    {s.warehouse ? ` · ${s.warehouse}` : ''}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                            <EventDetails item={item} />
                          </div>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <time
                                dateTime={item.at}
                                className="shrink-0 pt-0.5 tabular-nums text-body-xs text-content-secondary"
                              >
                                {formatAppTime(item.at)}
                              </time>
                            </TooltipTrigger>
                            <TooltipContent>{formatAppDateTimeAt(item.at)}</TooltipContent>
                          </Tooltip>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
            {hasMore && onLoadMore ? (
              <div className="flex justify-center pt-3">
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
