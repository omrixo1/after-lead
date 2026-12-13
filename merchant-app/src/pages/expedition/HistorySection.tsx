import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, ChevronRight, Download, MoreHorizontal, Printer, Search } from 'lucide-react'

import { Button, IconButton, Pagination, SkeletonBar, toast, useMotionEnabled } from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import {
  PeriodPicker,
  defaultPeriodRange,
  type PeriodPresetKey,
  type PeriodValue,
} from '@/components/ui/period-picker'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { LivreurLogo } from '@/components/livreur/LivreurLogo'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  fetchExpeditionHistory,
  type ExpeditionHistoryItem,
} from '@/lib/expedition-api'
import { currentAppDateLocale, TUNIS_TIME_ZONE } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { useLivreursQuery, usableLivreurs } from '@/lib/livreur'
import { queryKeys } from '@/lib/query-keys'
import { postManifestPrinted } from '@/lib/scan-dispatch-api'
import { openManifestsPdf, openPendingPdfTab } from '@/lib/shipping-api'
import { shortDate, tunisToday } from '@/lib/tunis-day'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

const EXP_EASE = [0.2, 0.8, 0, 1] as const
const PAGE_SIZE = 20

function shiftTunisDay(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T12:00:00+01:00`)
  d.setDate(d.getDate() + delta)
  return tunisToday(d)
}

function formatDayWhen(day: string): string {
  const d = new Date(`${day}T12:00:00+01:00`)
  return d.toLocaleDateString(currentAppDateLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: TUNIS_TIME_ZONE,
  })
}

type DayGroup = {
  day: string
  items: ExpeditionHistoryItem[]
  totalCod: number
  currency: string
}

function groupByDay(rows: ExpeditionHistoryItem[]): DayGroup[] {
  const map = new Map<string, DayGroup>()
  for (const r of rows) {
    const cur = map.get(r.day)
    if (cur) {
      cur.items.push(r)
      cur.totalCod += r.totalCod
    } else {
      map.set(r.day, { day: r.day, items: [r], totalCod: r.totalCod, currency: r.currency })
    }
  }
  return [...map.values()]
}

/**
 * « Jours précédents » = the only manifest history. Header « Historique » expands/scrolls here.
 * Filters + page live in the URL (?hist=&from=&to=&p=&hc=&hq=&carrier=).
 */
export function HistorySection({
  highlightManifestId,
  autoOpen,
  openRequest = 0,
  sectionRef,
}: {
  highlightManifestId: string | null
  autoOpen: boolean
  openRequest?: number
  sectionRef?: React.RefObject<HTMLElement | null>
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const motionOn = useMotionEnabled()
  const [searchParams, setSearchParams] = useSearchParams()
  const livreursQ = useLivreursQuery(token)

  const histOpen = searchParams.get('hist') === '1'
  const [expanded, setExpanded] = useState(histOpen || autoOpen)
  const localRef = useRef<HTMLElement | null>(null)
  const rootRef = sectionRef ?? localRef

  useEffect(() => {
    if (autoOpen) setExpanded(true)
  }, [autoOpen])
  useEffect(() => {
    if (openRequest > 0) {
      setExpanded(true)
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('hist', '1')
          return next
        },
        { replace: true },
      )
      requestAnimationFrame(() => {
        rootRef.current?.scrollIntoView({ behavior: motionOn ? 'smooth' : 'auto', block: 'start' })
      })
    }
  }, [openRequest, setSearchParams, rootRef, motionOn])

  useEffect(() => {
    if (histOpen && !expanded) setExpanded(true)
  }, [histOpen, expanded])

  const hq = searchParams.get('hq') ?? ''
  const from = searchParams.get('from') ?? ''
  const to = searchParams.get('to') ?? ''
  const carrier = searchParams.get('carrier') ?? ''
  const page = Math.max(1, Number.parseInt(searchParams.get('p') || '1', 10) || 1)
  const cursor = searchParams.get('hc')
  /** stack[i] = `hc` used to fetch page i+1 (page 1 = null). Survives ‹ › within the session. */
  const cursorStack = useRef<(string | null)[]>([null])

  useEffect(() => {
    cursorStack.current[page - 1] = cursor
  }, [page, cursor])

  const [searchDraft, setSearchDraft] = useState(hq)
  useEffect(() => setSearchDraft(hq), [hq])
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (searchDraft.trim() === hq) return
      patchUrl({ hq: searchDraft.trim() || null, p: '1', hc: null })
    }, 300)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only debounce draft
  }, [searchDraft])

  function patchUrl(patch: Record<string, string | null>) {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(patch)) {
          if (v == null || v === '') next.delete(k)
          else next.set(k, v)
        }
        if (expanded || patch.hist === '1') next.set('hist', '1')
        return next
      },
      { replace: true },
    )
  }

  function setExpandedAndUrl(next: boolean) {
    setExpanded(next)
    patchUrl({ hist: next ? '1' : null })
  }

  const today = tunisToday()
  /** Expédition windows end yesterday (no “today” manifests in history). */
  const expGetRange = useMemo(() => {
    return (preset: PeriodPresetKey) => {
      if (preset === 'yesterday') {
        const y = shiftTunisDay(today, -1)
        return { from: y, to: y }
      }
      if (preset === '7d') {
        return { from: shiftTunisDay(today, -7), to: shiftTunisDay(today, -1) }
      }
      if (preset === '30d') {
        return { from: shiftTunisDay(today, -30), to: shiftTunisDay(today, -1) }
      }
      return defaultPeriodRange(preset, today)
    }
  }, [today])

  const periodValue: PeriodValue = useMemo(() => {
    if (!from && !to) {
      return { preset: '7d', from: '', to: '' }
    }
    for (const key of ['yesterday', '7d', '30d'] as const) {
      const r = expGetRange(key)
      if (r.from === from && r.to === to) return { preset: key, from, to }
    }
    return { preset: 'custom', from, to }
  }, [from, to, expGetRange])

  const filtersKey = useMemo(
    () => ({
      q: hq,
      from: from || null,
      to: to || null,
      carrierAccountId: carrier || null,
      cursor: cursor || null,
      page,
      manifestId: hq ? null : highlightManifestId,
    }),
    [hq, from, to, carrier, cursor, page, highlightManifestId],
  )

  const q = useQuery({
    queryKey: scope
      ? [...queryKeys.orders.shipHistory(scope, hq, highlightManifestId), filtersKey]
      : ['orders', 'shipHistory', 'idle'],
    queryFn: () =>
      fetchExpeditionHistory(token!, {
        q: hq,
        cursor: cursor || null,
        dir: 'next',
        take: PAGE_SIZE,
        from: from || null,
        to: to || null,
        carrierAccountId: carrier || null,
        manifestId: hq ? null : highlightManifestId,
      }),
    enabled: Boolean(token && scope && expanded),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  })

  const rows = q.data?.items ?? []
  const total = q.data?.total ?? 0
  const nextCursor = q.data?.nextCursor ?? null
  const groups = useMemo(() => groupByDay(rows), [rows])
  const softReload = q.isFetching && Boolean(q.data)
  const fromIdx = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const toIdx = Math.min(page * PAGE_SIZE, total)

  const [reprintOk, setReprintOk] = useState<string | null>(null)
  const reprintTimer = useRef<number | null>(null)

  const onReprint = useCallback(
    async (row: ExpeditionHistoryItem) => {
      if (!token) return
      const tab = openPendingPdfTab()
      try {
        await openManifestsPdf(token, [row.manifestId], tab)
        void postManifestPrinted(token, row.manifestId).catch(() => undefined)
        setReprintOk(row.manifestId)
        if (reprintTimer.current) window.clearTimeout(reprintTimer.current)
        reprintTimer.current = window.setTimeout(() => setReprintOk(null), 1500)
      } catch (e) {
        tab?.close()
        toast.error(e instanceof Error && e.message ? e.message : t('lot.printError'))
      }
    },
    [token, t],
  )

  const prefetchNext = useCallback(() => {
    if (!token || !scope || !nextCursor) return
    void qc.prefetchQuery({
      queryKey: [
        ...queryKeys.orders.shipHistory(scope, hq, highlightManifestId),
        { ...filtersKey, cursor: nextCursor, page: page + 1 },
      ],
      queryFn: () =>
        fetchExpeditionHistory(token, {
          q: hq,
          cursor: nextCursor,
          dir: 'next',
          take: PAGE_SIZE,
          from: from || null,
          to: to || null,
          carrierAccountId: carrier || null,
          manifestId: hq ? null : highlightManifestId,
        }),
      staleTime: 30_000,
    })
  }, [token, scope, nextCursor, qc, hq, highlightManifestId, filtersKey, page, from, to, carrier])

  function goNext() {
    if (!nextCursor) return
    cursorStack.current[page] = nextCursor
    patchUrl({ p: String(page + 1), hc: nextCursor })
  }
  function goPrev() {
    if (page <= 1) return
    const prevPage = page - 1
    const prevHc = cursorStack.current[prevPage - 1] ?? null
    patchUrl({ p: String(prevPage), hc: prevHc })
  }

  // Keyboard J/K or arrows when the section is focused
  function onKeyNav(e: React.KeyboardEvent) {
    const tag = (e.target as HTMLElement)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    if (e.key === 'ArrowRight' || e.key === 'k' || e.key === 'K') {
      if (nextCursor) {
        e.preventDefault()
        goNext()
      }
    } else if (e.key === 'ArrowLeft' || e.key === 'j' || e.key === 'J') {
      if (page > 1) {
        e.preventDefault()
        goPrev()
      }
    }
  }

  const carriers = usableLivreurs(livreursQ.data?.items ?? [])

  return (
    <section
      ref={rootRef as React.RefObject<HTMLElement>}
      id="exp-history"
      className="border-t border-surface-border-subtle"
      tabIndex={0}
      onKeyDown={onKeyNav}
    >
      <button
        type="button"
        className="flex h-10 w-full items-center gap-1.5 px-3.5 text-start text-body-md text-content"
        aria-expanded={expanded}
        onClick={() => setExpandedAndUrl(!expanded)}
      >
        <ChevronRight
          className={cn(
            'size-4 transition-transform duration-[200ms] ease-[var(--motion-ease-enter)] rtl:rotate-180',
            expanded && 'rotate-90 rtl:rotate-90',
          )}
          aria-hidden
        />
        {t('exp.history.title')}
      </button>
      <Collapsible open={expanded}>
        <CollapsibleContent>
          <div className="relative space-y-2 px-3.5 pb-3">
            {softReload ? (
              <div
                aria-hidden
                className="absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden bg-transparent"
              >
                <div className="h-full w-1/3 animate-[exp-load_1s_ease-in-out_infinite] bg-info-strong" />
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex h-8 min-w-[12rem] flex-1 items-center gap-1.5 rounded-lg px-2.5 text-muted-foreground shadow-[inset_0_0_0_1px_var(--surface-border)]">
                <Search className="size-3.5 shrink-0" aria-hidden />
                <input
                  type="search"
                  name="app-search"
                  autoComplete="off"
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                  placeholder={t('exp.history.search')}
                  aria-label={t('exp.history.search')}
                  className="w-full min-w-0 bg-transparent text-body-md outline-none placeholder:text-muted-foreground"
                />
              </label>
              <PeriodPicker
                presets={['yesterday', '7d', '30d']}
                allowCustom
                size="sm"
                getRange={expGetRange}
                ariaLabel={t('exp.history.dateRange')}
                placeholder={t('exp.history.dateRange')}
                value={
                  from || to
                    ? periodValue
                    : { preset: 'custom', from: undefined, to: undefined }
                }
                onChange={(next) =>
                  patchUrl({
                    from: next.from || null,
                    to: next.to || null,
                    p: '1',
                    hc: null,
                  })
                }
              />
              {carriers.length > 0 ? (
                <select
                  value={carrier}
                  aria-label={t('exp.history.carrier')}
                  className="h-8 rounded-lg bg-transparent px-2 text-body-md shadow-[inset_0_0_0_1px_var(--surface-border)]"
                  onChange={(e) => patchUrl({ carrier: e.target.value || null, p: '1', hc: null })}
                >
                  <option value="">{t('exp.history.carrierAll')}</option>
                  {carriers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              ) : null}
              {(from || to) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => patchUrl({ from: null, to: null, p: '1', hc: null })}
                >
                  {t('exp.history.clearDates')}
                </Button>
              )}
            </div>

            {q.isPending && !q.data ? (
              <div className="space-y-0" aria-busy>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="flex h-11 items-center gap-2.5 border-b border-surface-border-subtle px-1">
                    <SkeletonBar width={20} />
                    <SkeletonBar width={100} />
                    <SkeletonBar width={80} className="ms-auto" />
                  </div>
                ))}
              </div>
            ) : q.isError ? (
              <p className="text-body-md text-critical-strong">{t('exp.history.error')}</p>
            ) : rows.length === 0 ? (
              <p className="py-4 text-body-md text-content-secondary">{t('exp.history.empty')}</p>
            ) : (
              <div className={cn(softReload && 'opacity-60 transition-opacity duration-150')}>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`${page}-${hq}-${from}-${to}-${carrier}`}
                    initial={motionOn ? { opacity: 0 } : false}
                    animate={{ opacity: 1 }}
                    exit={motionOn ? { opacity: 0 } : undefined}
                    transition={{ duration: 0.15, ease: EXP_EASE }}
                  >
                    {groups.map((g) => (
                      <div key={g.day}>
                        <div className="sticky top-0 z-10 flex h-8 items-center gap-2 bg-surface-2 px-1 text-body-sm text-content-secondary backdrop-blur-sm">
                          {t(g.items.length === 1 ? 'exp.history.dayHeader.one' : 'exp.history.dayHeader', {
                            when: formatDayWhen(g.day),
                            count: g.items.length,
                            amount: formatMoney(g.totalCod, g.currency),
                          })}
                        </div>
                        <ul>
                          {g.items.map((r) => (
                            <HistoryRow
                              key={r.manifestId}
                              row={r}
                              highlight={highlightManifestId === r.manifestId}
                              reprintOk={reprintOk === r.manifestId}
                              onReprint={() => void onReprint(r)}
                              onOpen={() => {
                                if (r.lotId) {
                                  navigate(`/app/orders/expedition/lots/${encodeURIComponent(r.lotId)}`)
                                } else {
                                  toast.error(t('exp.history.noLot'))
                                }
                              }}
                              onDownload={() => void onReprint(r)}
                            />
                          ))}
                        </ul>
                      </div>
                    ))}
                  </motion.div>
                </AnimatePresence>
              </div>
            )}

            {expanded && (total > 0 || q.isSuccess) ? (
              <div
                className="sticky bottom-0 z-10 -mx-3.5 border-t border-surface-border-subtle bg-surface-2 px-3.5 pt-1"
                onMouseEnter={prefetchNext}
                onFocus={prefetchNext}
              >
                <Pagination
                  label={t('exp.history.footerRange', {
                    from: total === 0 ? 0 : fromIdx,
                    to: total === 0 ? 0 : toIdx,
                    total,
                  })}
                  onPrev={goPrev}
                  onNext={goNext}
                  prevDisabled={page <= 1 || softReload || total === 0}
                  nextDisabled={!nextCursor || softReload || total === 0}
                  prevLabel={t('common.previous')}
                  nextLabel={t('common.next')}
                  className="px-0"
                />
              </div>
            ) : null}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </section>
  )
}

function HistoryRow({
  row,
  highlight,
  reprintOk,
  onReprint,
  onOpen,
  onDownload,
}: {
  row: ExpeditionHistoryItem
  highlight: boolean
  reprintOk: boolean
  onReprint: () => void
  onOpen: () => void
  onDownload: () => void
}) {
  const { t } = useI18n()
  return (
    <li
      className={cn(
        'group flex h-11 cursor-pointer items-center gap-2.5 border-b border-surface-border-subtle px-1 hover:bg-surface-hover',
        highlight && 'bg-primary/5',
      )}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      role="button"
      tabIndex={0}
    >
      <LivreurLogo carrierKey={row.carrier?.carrierKey ?? 'none'} size="xs" />
      <span className="min-w-0 truncate text-body-md">{row.carrier?.name ?? row.carrierLabel ?? '—'}</span>
      <span className="shrink-0 font-mono text-body-sm text-content-secondary" dir="ltr">
        {row.code}
      </span>
      <span className="shrink-0 text-body-sm text-content-secondary tabular-nums">
        {t(row.orderCount === 1 ? 'exp.history.parcels.one' : 'exp.history.parcels', { count: row.orderCount })}
      </span>
      <span className="ms-auto shrink-0 text-body-md font-medium tabular-nums">
        {formatMoney(row.totalCod, row.currency)}
      </span>
      {row.handedOverAt ? (
        <span className="inline-flex shrink-0 items-center gap-1 text-body-sm text-content-secondary">
          {t('exp.history.handedQuiet', { date: shortDate(row.handedOverAt) })}
          <Check className="size-3 text-success-strong" strokeWidth={2.5} aria-hidden />
        </span>
      ) : (
        <span className="inline-flex shrink-0 items-center rounded-full bg-warning-soft px-2 py-0.5 text-badge text-warning-strong">
          {t('exp.history.notHanded')}
        </span>
      )}
      <div
        className="flex shrink-0 items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <IconButton
              type="button"
              variant="ghost"
              size="icon-sm"
              label={t('exp.history.reprint')}
              icon={reprintOk ? <Check className="size-3.5 text-success-strong" /> : <Printer className="size-3.5" />}
              onClick={onReprint}
            />
          </TooltipTrigger>
          <TooltipContent>{t('exp.history.reprint')}</TooltipContent>
        </Tooltip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              type="button"
              variant="ghost"
              size="icon-sm"
              label={t('orders.moreActions')}
              icon={<MoreHorizontal className="size-3.5" />}
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onOpen}>{t('exp.card.showParcels')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={onDownload}>
              <Download />
              {t('exp.history.downloadPdf')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  )
}
