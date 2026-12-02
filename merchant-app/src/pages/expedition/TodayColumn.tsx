import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronDown, ChevronRight, FileText, Search, Truck, X } from 'lucide-react'

import { Button, ConfirmDialog, Input, Skeleton, Spinner, toast } from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { LivreurLogo } from '@/components/livreur/LivreurLogo'
import {
  fetchExpeditionHistory,
  type ExpeditionCard,
  type ExpeditionHistoryItem,
} from '@/lib/expedition-api'
import { formatAppTime } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { postManifestPrinted } from '@/lib/scan-dispatch-api'
import { handOverLot } from '@/lib/shipping-lots-api'
import { openManifestsPdf, openPendingPdfTab } from '@/lib/shipping-api'
import { isTunisToday, shortDate } from '@/lib/tunis-day'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { printManifestPdf } from '@/pages/expedition/print-manifest'

export type TodayFilter = 'sent' | 'handed' | null

/** Parcels of a livreur being sent right now (before the server lists them in its manifest). */
export type PendingSend = { carrierId: string; name: string; carrierKey: string; count: number }

const CARD = 'rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900'

type LivreurGroup = {
  key: string
  carrier: { id: string; name: string; carrierKey: string }
  pickups: ExpeditionCard[]
  orderCount: number
  totalCod: number
  currency: string
  allHanded: boolean
  anyOpen: boolean
}

function groupByLivreur(cards: ExpeditionCard[]): LivreurGroup[] {
  const map = new Map<string, LivreurGroup>()
  for (const c of cards) {
    if (!c.carrier) continue
    const cur = map.get(c.carrier.id)
    if (cur) {
      cur.pickups.push(c)
      cur.orderCount += c.orderCount
      cur.totalCod += c.totalCod
      cur.allHanded = cur.allHanded && c.handed
      cur.anyOpen = cur.anyOpen || !c.handed
    } else {
      map.set(c.carrier.id, {
        key: c.carrier.id,
        carrier: c.carrier,
        pickups: [c],
        orderCount: c.orderCount,
        totalCod: c.totalCod,
        currency: c.currency,
        allHanded: c.handed,
        anyOpen: !c.handed,
      })
    }
  }
  return [...map.values()]
}

/**
 * « Aujourd'hui »: summary cards per livreur / ramassage — parcels live on the dedicated lot page.
 */
export function TodayColumn({
  cards,
  late,
  pending,
  filter,
  onClearFilter,
  canHandOver,
  loading,
  highlightManifestId,
  onChanged,
  hideTitle = false,
  historyRequest = 0,
}: {
  cards: ExpeditionCard[]
  late: ExpeditionCard[]
  pending: PendingSend[]
  filter: TodayFilter
  onClearFilter: () => void
  canHandOver: boolean
  loading: boolean
  highlightManifestId: string | null
  onChanged: () => void
  onOpenOrder?: (orderId: string) => void
  /** When embedded in the right-panel tabs, skip the « Aujourd'hui » heading. */
  hideTitle?: boolean
  /** Bump to expand « Jours précédents » from the page header. */
  historyRequest?: number
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const navigate = useNavigate()
  const [askHandOver, setAskHandOver] = useState<{
    lotIds: string[]
    count: number
    totalCod: number
    currency: string
    carrierName: string
  } | null>(null)
  const [busy, setBusy] = useState<{ key: string; action: 'print' | 'handOver' } | null>(null)
  const [handedOpen, setHandedOpen] = useState<Set<string>>(new Set())
  const [lateOpen, setLateOpen] = useState<Set<string>>(new Set())
  const [livreurOpen, setLivreurOpen] = useState<Set<string>>(new Set())

  const shown = useMemo(
    () => cards.filter((c) => (filter === 'sent' ? !c.handed : filter === 'handed' ? c.handed : true)),
    [cards, filter],
  )
  const groups = useMemo(() => groupByLivreur(shown), [shown])
  const seededOpen = useRef(false)
  useEffect(() => {
    if (seededOpen.current || groups.length === 0) return
    seededOpen.current = true
    setLivreurOpen(
      new Set(
        groups
          .filter((g) => g.anyOpen || pending.some((p) => p.carrierId === g.carrier.id))
          .map((g) => g.key),
      ),
    )
  }, [groups, pending])
  const lateGroups = useMemo(() => groupByLivreur(late), [late])
  const ghosts = filter === 'handed' ? [] : pending.filter((p) => !cards.some((c) => !c.handed && c.carrier?.id === p.carrierId))

  async function onManifest(card: ExpeditionCard) {
    if (!token) return
    setBusy({ key: card.lotId, action: 'print' })
    try {
      await printManifestPdf(token, card.lotId, t('exp.manifest.downloaded'))
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('lot.printError'))
    } finally {
      setBusy(null)
    }
  }

  async function confirmHandOver() {
    if (!token || !askHandOver) return
    const handOverKey = askHandOver.lotIds.join(',')
    setBusy({ key: handOverKey, action: 'handOver' })
    try {
      let handed = 0
      let failed = 0
      for (const lotId of askHandOver.lotIds) {
        const res = await handOverLot(token, lotId)
        handed += res.handedOver
        failed += res.failed.length
      }
      if (failed) toast.warning(t('lot.handOverFailed', { count: failed }))
      if (handed > 0) toast.success(t('lot.handOverDone', { count: handed, carrier: askHandOver.carrierName }))
      setAskHandOver(null)
      onChanged()
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('lot.handOverError'))
    } finally {
      setBusy(null)
    }
  }

  function openParcels(lotId: string) {
    navigate(`/app/orders/expedition/lots/${encodeURIComponent(lotId)}`)
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      {/* Late is not « today » — sit above the Aujourd'hui heading (under the funnel). */}
      {lateGroups.length > 0 && !filter ? (
        <div id="exp-late-section" className="space-y-2 scroll-mt-4">
          {lateGroups.map((g) => {
            const open = lateOpen.has(g.key)
            return (
              <div key={g.key} className="overflow-hidden rounded-xl border border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40">
                <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-[13px] text-red-900 dark:text-red-100">
                  <LivreurLogo carrierKey={g.carrier.carrierKey} size="sm" />
                  <p className="min-w-0 flex-1 font-semibold">
                    {t(g.orderCount === 1 ? 'exp.late.banner.one' : 'exp.late.banner', {
                      count: g.orderCount,
                      date: shortDate(g.pickups.map((p) => p.day).sort()[0]!),
                      carrier: g.carrier.name,
                    })}
                  </p>
                  <button
                    type="button"
                    className="font-semibold underline-offset-2 hover:underline"
                    onClick={() =>
                      setLateOpen((prev) => {
                        const next = new Set(prev)
                        if (next.has(g.key)) next.delete(g.key)
                        else next.add(g.key)
                        return next
                      })
                    }
                  >
                    {t('exp.late.view')}
                  </button>
                  {canHandOver ? (
                    <Button
                      type="button"
                      size="sm"
                      loading={busy?.key === g.pickups.map((p) => p.lotId).join(',') && busy.action === 'handOver'}
                      onClick={() =>
                        setAskHandOver({
                          lotIds: g.pickups.map((p) => p.lotId),
                          count: g.orderCount,
                          totalCod: g.totalCod,
                          currency: g.currency,
                          carrierName: g.carrier.name,
                        })
                      }
                    >
                      <Check />
                      {t('exp.late.handOver')}
                    </Button>
                  ) : null}
                </div>
                {open ? (
                  <ul className="space-y-1 border-t border-red-200 bg-white/70 px-2 py-2 dark:border-red-900 dark:bg-neutral-950/40">
                    {g.pickups.map((card) => (
                      <li key={card.lotId}>
                        <PickupRow
                          card={card}
                          pickupN={null}
                          busy={busy}
                          canHandOver={canHandOver}
                          highlightManifestId={highlightManifestId}
                          onManifest={() => void onManifest(card)}
                          onHandOver={() =>
                            setAskHandOver({
                              lotIds: [card.lotId],
                              count: card.orderCount,
                              totalCod: card.totalCod,
                              currency: card.currency,
                              carrierName: g.carrier.name,
                            })
                          }
                          onParcels={() => openParcels(card.lotId)}
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : null}

      {!hideTitle || filter ? (
        <div className="flex items-center justify-between gap-2">
          {!hideTitle ? <h2 className="text-lg font-bold tracking-tight">{t('exp.today.title')}</h2> : <span />}
          {filter ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-1 text-[12px] font-medium hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700"
              onClick={onClearFilter}
            >
              {t('exp.today.filter', { label: t(filter === 'sent' ? 'exp.counter.sent' : 'exp.counter.handed') })}
              <X className="size-3" aria-hidden />
              <span className="sr-only">{t('exp.today.clearFilter')}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-3" aria-busy>
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-36 w-full rounded-xl" />
          ))}
        </div>
      ) : groups.length === 0 && ghosts.length === 0 ? (
        <p className={cn(CARD, 'px-4 py-8 text-center text-[13px] text-neutral-500')}>
          {filter ? t('exp.today.noMatch') : t('exp.today.empty')}
        </p>
      ) : (
        <div className={cn(!hideTitle && CARD, 'overflow-x-auto')}>
          {groups.map((g) => {
            const pendingHere = pending.find((p) => p.carrierId === g.carrier.id)
            const remisN = g.pickups.filter((p) => p.handed).reduce((s, p) => s + p.orderCount, 0)
            const toHandN = g.pickups.filter((p) => !p.handed).reduce((s, p) => s + p.orderCount, 0)
            const sendingN = pendingHere?.count ?? 0
            const barTotal = Math.max(1, remisN + toHandN + sendingN)
            const open = livreurOpen.has(g.key)
            return (
              <article key={g.key} className={cn('overflow-hidden border-b border-neutral-100 last:border-b-0 dark:border-neutral-800')}>
                <button
                  type="button"
                  className="grid w-full grid-cols-[14px_minmax(140px,190px)_minmax(0,1fr)_64px_80px_minmax(140px,210px)] items-center gap-3 px-3.5 py-3 text-start hover:bg-neutral-50 dark:hover:bg-neutral-800/40"
                  aria-expanded={open}
                  onClick={() =>
                    setLivreurOpen((prev) => {
                      const next = new Set(prev)
                      if (next.has(g.key)) next.delete(g.key)
                      else next.add(g.key)
                      return next
                    })
                  }
                >
                  <ChevronRight
                    className={cn('size-3.5 text-neutral-400 transition-transform', open && 'rotate-90')}
                    aria-hidden
                  />
                  <div className="flex min-w-0 items-center gap-2.5">
                    <LivreurLogo carrierKey={g.carrier.carrierKey} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-bold">{g.carrier.name}</div>
                      <div className="text-[12px] text-neutral-500">
                        {t(g.pickups.length === 1 ? 'exp.livreur.pickup.one' : 'exp.livreur.pickups', { n: g.pickups.length })}
                        {g.carrier.carrierKey !== 'internal' ? ` · ${t('exp.livreur.api')}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="flex h-1.5 overflow-hidden rounded bg-neutral-200 dark:bg-neutral-700">
                      {remisN > 0 ? <i className="block h-full bg-emerald-600" style={{ width: `${(remisN / barTotal) * 100}%` }} /> : null}
                      {toHandN > 0 ? <i className="block h-full bg-amber-500" style={{ width: `${(toHandN / barTotal) * 100}%` }} /> : null}
                      {sendingN > 0 ? <i className="block h-full bg-sky-600" style={{ width: `${(sendingN / barTotal) * 100}%` }} /> : null}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-2.5 text-[11.5px] text-neutral-500">
                      {remisN > 0 ? <span>{t('exp.livreur.remis', { n: remisN })}</span> : null}
                      {toHandN > 0 ? <span>{t('exp.livreur.toHand', { n: toHandN })}</span> : null}
                      {sendingN > 0 ? <span>{t('exp.livreur.sending', { n: sendingN })}</span> : null}
                    </div>
                  </div>
                  <div className="text-end tabular-nums">
                    <div className="text-[14px] font-bold">{g.orderCount}</div>
                    <div className="text-[11px] text-neutral-500">{t('exp.livreur.colisLabel')}</div>
                  </div>
                  <div className="text-end tabular-nums">
                    <div className="text-[14px] font-bold">{formatMoney(g.totalCod, g.currency).replace(/\s*TND$/, '')}</div>
                    <div className="text-[11px] text-neutral-500">{t('exp.livreur.codLabel')}</div>
                  </div>
                  <div className="flex justify-end">
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold',
                        g.anyOpen
                          ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                          : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
                      )}
                    >
                      {g.anyOpen
                        ? t('exp.livreur.toHand', { n: toHandN })
                        : g.pickups[0]?.handedOverAt
                          ? isTunisToday(g.pickups[0].handedOverAt)
                            ? t('exp.chip.handed', { time: formatAppTime(g.pickups[0].handedOverAt) })
                            : t('exp.chip.handedDay', { date: shortDate(g.pickups[0].handedOverAt) })
                          : t('lot.handOver')}
                    </span>
                  </div>
                </button>
                {!open ? null : (
                <div className="border-t border-neutral-100 bg-neutral-50/80 dark:border-neutral-800 dark:bg-neutral-950/40">

                <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {(() => {
                    // Ramassage N = creation order for this livreur today (open + remis), not only open ones.
                    const ranked = [...g.pickups].sort((a, b) => {
                      const ta = a.sentAt ?? a.day
                      const tb = b.sentAt ?? b.day
                      return ta.localeCompare(tb) || a.lotId.localeCompare(b.lotId)
                    })
                    const pickupNOf = new Map(ranked.map((c, i) => [c.lotId, i + 1]))
                    const openCards = ranked.filter((c) => !c.handed)
                    const handedCards = ranked.filter((c) => c.handed)
                    const handedExpanded = handedOpen.has(g.key)
                    return (
                      <>
                        {handedCards.length > 0 ? (
                          <li className="px-3 py-2.5">
                            <button
                              type="button"
                              className="inline-flex w-full items-center gap-1.5 text-start text-[13px] font-semibold text-emerald-800 dark:text-emerald-200"
                              aria-expanded={handedExpanded}
                              onClick={() =>
                                setHandedOpen((prev) => {
                                  const next = new Set(prev)
                                  if (next.has(g.key)) next.delete(g.key)
                                  else next.add(g.key)
                                  return next
                                })
                              }
                            >
                              {handedExpanded ? (
                                <ChevronDown className="size-3.5 shrink-0" aria-hidden />
                              ) : (
                                <ChevronRight className="size-3.5 shrink-0 rtl:rotate-180" aria-hidden />
                              )}
                              {t(
                                handedCards.length === 1 ? 'exp.pickup.handedCollapsed.one' : 'exp.pickup.handedCollapsed',
                                { count: handedCards.length },
                              )}
                            </button>
                            {handedExpanded
                              ? handedCards.map((card) => (
                                  <PickupRow
                                    key={card.lotId}
                                    card={card}
                                    pickupN={pickupNOf.get(card.lotId) ?? null}
                                    busy={busy}
                                    canHandOver={canHandOver}
                                    highlightManifestId={highlightManifestId}
                                    onManifest={() => void onManifest(card)}
                                    onHandOver={() =>
                                      setAskHandOver({
                                        lotIds: [card.lotId],
                                        count: card.orderCount,
                                        totalCod: card.totalCod,
                                        currency: card.currency,
                                        carrierName: g.carrier.name,
                                      })
                                    }
                                    onParcels={() => openParcels(card.lotId)}
                                  />
                                ))
                              : null}
                          </li>
                        ) : null}
                        {openCards.map((card) => (
                          <li key={card.lotId} className="px-3 py-2.5">
                            <PickupRow
                              card={card}
                              pickupN={pickupNOf.get(card.lotId) ?? null}
                              busy={busy}
                              canHandOver={canHandOver}
                              highlightManifestId={highlightManifestId}
                              onManifest={() => void onManifest(card)}
                              onHandOver={() =>
                                setAskHandOver({
                                  lotIds: [card.lotId],
                                  count: card.orderCount,
                                  totalCod: card.totalCod,
                                  currency: card.currency,
                                  carrierName: g.carrier.name,
                                })
                              }
                              onParcels={() => openParcels(card.lotId)}
                            />
                          </li>
                        ))}
                      </>
                    )
                  })()}
                </ul>
                </div>
                )}
              </article>
            )
          })}
          {ghosts.map((g) => (
            <article key={`pending-${g.carrierId}`} className="flex items-center gap-3 border-t border-neutral-100 p-3 dark:border-neutral-800">
              <LivreurLogo carrierKey={g.carrierKey} size="sm" />
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-[13px] font-bold tracking-tight">{g.name}</h3>
                <p className="flex items-center gap-1 text-[12px] font-semibold text-amber-700 dark:text-amber-300">
                  <Spinner className="size-3" />
                  {t('exp.card.inProgress', { count: g.count })}
                </p>
              </div>
              <Truck className="size-5 text-neutral-400" aria-hidden />
            </article>
          ))}
        </div>
      )}

      <HistorySection
        highlightManifestId={highlightManifestId}
        autoOpen={!loading && Boolean(highlightManifestId) && !cards.some((c) => c.manifestId === highlightManifestId)}
        openRequest={historyRequest}
      />

      <ConfirmDialog
        open={askHandOver != null}
        onOpenChange={(o) => {
          if (!o && !busy) setAskHandOver(null)
        }}
        title={t('lot.handOverTitle')}
        description={
          askHandOver
            ? t('exp.livreur.handOverConfirm', {
                count: askHandOver.count,
                amount: formatMoney(askHandOver.totalCod, askHandOver.currency),
                carrier: askHandOver.carrierName,
              })
            : undefined
        }
        confirmLabel={t('lot.handOverAction')}
        cancelLabel={t('common.cancel')}
        loading={busy?.action === 'handOver'}
        onConfirm={() => void confirmHandOver()}
      />
    </div>
  )
}

function PickupRow({
  card,
  pickupN,
  busy,
  canHandOver,
  highlightManifestId,
  onManifest,
  onHandOver,
  onParcels,
}: {
  card: ExpeditionCard
  pickupN: number | null
  busy: { key: string; action: 'print' | 'handOver' } | null
  canHandOver: boolean
  highlightManifestId: string | null
  onManifest: () => void
  onHandOver: () => void
  onParcels: () => void
}) {
  const { t } = useI18n()
  const isBusy = busy?.key === card.lotId
  const scanned = card.scannedCount ?? card.orderCount
  const remis = card.remisCount ?? (card.handed ? card.orderCount : 0)
  const meta = card.handed
    ? card.handedOverAt
      ? t('exp.pickup.handedMeta', { time: formatAppTime(card.handedOverAt) })
      : null
    : card.sentAt
      ? t('exp.pickup.sent', { time: formatAppTime(card.sentAt) })
      : null
  return (
    <div
      className={cn(
        'mt-2 border-t border-neutral-100 pt-2 first:mt-0 first:border-t-0 first:pt-0 dark:border-neutral-800',
        highlightManifestId && card.manifestId === highlightManifestId && 'rounded-md bg-primary/5 px-2 py-1',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-50">
            {pickupN != null ? t('exp.pickup.n', { n: pickupN }) : card.ref}
            {meta ? <span className="ms-2 font-normal text-neutral-500">{meta}</span> : null}
          </p>
          <p className="text-[12px] text-neutral-500">
            {t(card.orderCount === 1 ? 'exp.card.meta.one' : 'exp.card.meta', {
              count: card.orderCount,
              amount: formatMoney(card.totalCod, card.currency),
            })}
          </p>
          <p className="text-[12px] font-medium tabular-nums text-neutral-600 dark:text-neutral-300">
            {t('exp.card.progress', { scanned, total: card.orderCount, remis })}
          </p>
          {pickupN != null ? (
            <p className="font-mono text-[11px] text-neutral-400" dir="ltr">
              {card.ref}
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="px-2"
          title={t('exp.card.manifest')}
          aria-label={t('exp.card.manifest')}
          loading={isBusy && busy?.action === 'print'}
          disabled={busy != null}
          onClick={onManifest}
        >
          <FileText />
        </Button>
        {!card.handed && canHandOver ? (
          <Button type="button" size="sm" loading={isBusy && busy?.action === 'handOver'} disabled={busy != null} onClick={onHandOver}>
            {t('exp.livreur.remettre')}
          </Button>
        ) : null}
        <Button type="button" variant="ghost" size="sm" onClick={onParcels}>
          {t('exp.livreur.parcels')}
        </Button>
      </div>
    </div>
  )
}

/** « Jours précédents »: collapsed; searchable + optional Tunis date range. */
function HistorySection({
  highlightManifestId,
  autoOpen,
  openRequest = 0,
}: {
  highlightManifestId: string | null
  autoOpen: boolean
  openRequest?: number
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    if (autoOpen) setExpanded(true)
  }, [autoOpen])
  useEffect(() => {
    if (openRequest > 0) setExpanded(true)
  }, [openRequest])
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search.trim()), 300)
    return () => window.clearTimeout(id)
  }, [search])

  const q = useInfiniteQuery({
    queryKey: scope
      ? [...queryKeys.orders.shipHistory(scope, debounced, highlightManifestId), from, to]
      : ['orders', 'shipHistory', 'idle'],
    queryFn: ({ pageParam }) =>
      fetchExpeditionHistory(token!, {
        q: debounced,
        before: pageParam,
        manifestId: debounced ? null : highlightManifestId,
        from: from || null,
        to: to || null,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    enabled: Boolean(token && scope && expanded),
    staleTime: 30_000,
  })
  const rows: ExpeditionHistoryItem[] = q.data?.pages.flatMap((p) => p.items) ?? []

  async function onReprint(row: ExpeditionHistoryItem) {
    if (!token) return
    const tab = openPendingPdfTab()
    setBusyId(row.manifestId)
    try {
      await openManifestsPdf(token, [row.manifestId], tab)
      void postManifestPrinted(token, row.manifestId).catch(() => undefined)
    } catch (e) {
      tab?.close()
      toast.error(e instanceof Error && e.message ? e.message : t('lot.printError'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="mt-1">
      <button
        type="button"
        className="flex w-full items-center gap-1.5 text-start text-[14px] font-semibold text-neutral-700 dark:text-neutral-200"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        {expanded ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4 rtl:rotate-180" aria-hidden />}
        {t('exp.history.title')}
      </button>
      {expanded ? (
        <div className="mt-2 space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('exp.history.search')}
              aria-label={t('exp.history.search')}
              className="ps-8"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              aria-label={t('exp.history.from')}
              className="w-auto"
            />
            <span className="text-[12px] text-neutral-500">{t('exp.history.rangeSep')}</span>
            <Input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              aria-label={t('exp.history.to')}
              className="w-auto"
            />
          </div>
          {q.isPending ? (
            <div className="space-y-1.5" aria-busy>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-lg" />
              ))}
            </div>
          ) : q.isError ? (
            <p className="text-[13px] text-red-600">{t('exp.history.error')}</p>
          ) : rows.length === 0 ? (
            <p className="text-[13px] text-neutral-500">{t('exp.history.empty')}</p>
          ) : (
            <ul className="space-y-1.5">
              {rows.map((r) => (
                <li
                  key={r.manifestId}
                  className={cn(
                    CARD,
                    'flex items-center gap-2.5 px-3 py-2',
                    highlightManifestId === r.manifestId && 'ring-2 ring-primary',
                  )}
                >
                  <LivreurLogo carrierKey={r.carrier?.carrierKey ?? 'none'} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                      <span className="truncate font-semibold">{r.carrier?.name ?? r.carrierLabel ?? '—'}</span>
                      <span className="font-mono text-[11px] text-neutral-500" dir="ltr">
                        {r.code}
                      </span>
                    </div>
                    <div className="truncate text-[12px] tabular-nums text-neutral-500">
                      {shortDate(r.day)} ·{' '}
                      {t(r.orderCount === 1 ? 'exp.card.meta.one' : 'exp.card.meta', {
                        count: r.orderCount,
                        amount: formatMoney(r.totalCod, r.currency),
                      })}
                      {' · '}
                      {r.handedOverAt ? t('exp.card.handedOn', { date: shortDate(r.handedOverAt) }) : t('exp.history.notHanded')}
                    </div>
                  </div>
                  <Button type="button" size="sm" variant="secondary" loading={busyId === r.manifestId} onClick={() => void onReprint(r)}>
                    <FileText />
                    {t('exp.history.reprint')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {q.hasNextPage ? (
            <Button type="button" variant="ghost" size="sm" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
              {t('exp.history.more')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
