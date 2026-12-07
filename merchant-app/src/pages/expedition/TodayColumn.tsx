import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronDown, ChevronRight, FileText, Search, Truck, X } from 'lucide-react'

import { Button, ConfirmDialog, Input, SkeletonBar, Spinner, toast } from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { dt } from '@/components/data-table'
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
import { CompactEmpty } from '@/components/layout/CompactEmpty'
import { printManifestPdf } from '@/pages/expedition/print-manifest'

export type TodayFilter = 'sent' | 'handed' | null

/** Parcels of a livreur being sent right now (before the server lists them in its manifest). */
export type PendingSend = { carrierId: string; name: string; carrierKey: string; count: number }

const CARD = 'rounded-[20px] bg-surface-2 shadow-card'
/** Livreur row grid — shared by the column header and the rows. */
const ROW_GRID = 'grid grid-cols-[14px_minmax(140px,190px)_minmax(0,1fr)_64px_80px_minmax(140px,210px)] items-center gap-3 px-3.5'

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
              <div key={g.key} className="overflow-hidden rounded-xl bg-critical-soft text-critical-strong">
                <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-body-md">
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
                    className="font-medium underline-offset-2 hover:underline"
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
                  <ul className="space-y-1 border-t border-current/15 bg-surface-2 px-2 py-2 text-content">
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
          {!hideTitle ? <h2 className="text-lg font-medium tracking-tight">{t('exp.today.title')}</h2> : <span />}
          {filter ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full bg-fill px-2.5 py-1 text-body-sm text-content hover:bg-fill-hover"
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
        <div className={cn(!hideTitle && CARD, 'overflow-hidden')} aria-busy>
          {[0, 1, 2].map((i) => (
            <div key={i} className={cn(ROW_GRID, 'h-14 border-b border-surface-border-subtle last:border-b-0')}>
              <span />
              <SkeletonBar width={120} />
              <SkeletonBar width={180} />
              <SkeletonBar width={24} className="ms-auto" />
              <SkeletonBar width={48} className="ms-auto" />
              <SkeletonBar width={80} className="ms-auto" />
            </div>
          ))}
        </div>
      ) : groups.length === 0 && ghosts.length === 0 ? (
        <div className={cn(!hideTitle && CARD)}>
          <CompactEmpty
            icon={Truck}
            title={filter ? t('exp.today.noMatch') : t('exp.today.emptyTitle')}
            line={filter ? undefined : t('exp.today.emptyLine')}
          />
        </div>
      ) : (
        <div className={cn(!hideTitle && CARD, 'overflow-x-auto')}>
          <div role="row" className={cn(ROW_GRID, 'h-[31px] min-w-[640px]', dt.header, dt.headerBg)}>
            <span />
            <span>{t('exp.col.livreur')}</span>
            <span>{t('exp.col.progress')}</span>
            <span className="text-end">{t('exp.col.parcels')}</span>
            <span className="text-end">{t('exp.parcels.col.cod')}</span>
            <span className="text-end">{t('exp.parcels.col.status')}</span>
          </div>
          {groups.map((g) => {
            const pendingHere = pending.find((p) => p.carrierId === g.carrier.id)
            const remisN = g.pickups.filter((p) => p.handed).reduce((s, p) => s + p.orderCount, 0)
            const toHandN = g.pickups.filter((p) => !p.handed).reduce((s, p) => s + p.orderCount, 0)
            const sendingN = pendingHere?.count ?? 0
            const barTotal = Math.max(1, remisN + toHandN + sendingN)
            const open = livreurOpen.has(g.key)
            return (
              <article key={g.key} className="min-w-[640px] overflow-hidden border-b border-surface-border-subtle last:border-b-0">
                <button
                  type="button"
                  className={cn(ROW_GRID, 'w-full py-2.5 text-start hover:bg-surface-hover')}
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
                    className={cn('size-3.5 text-content-secondary transition-transform rtl:rotate-180', open && 'rotate-90 rtl:rotate-90')}
                    aria-hidden
                  />
                  <div className="flex min-w-0 items-center gap-2.5">
                    <LivreurLogo carrierKey={g.carrier.carrierKey} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate text-body-md">{g.carrier.name}</div>
                      <div className="text-body-sm text-content-secondary">
                        {t(g.pickups.length === 1 ? 'exp.livreur.pickup.one' : 'exp.livreur.pickups', { n: g.pickups.length })}
                        {g.carrier.carrierKey !== 'internal' ? ` · ${t('exp.livreur.api')}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="flex h-1.5 overflow-hidden rounded bg-fill-active">
                      {remisN > 0 ? <i className="block h-full bg-[var(--chart-status-inDelivery)]" style={{ width: `${(remisN / barTotal) * 100}%` }} /> : null}
                      {toHandN > 0 ? <i className="block h-full bg-[var(--chart-status-pending)]" style={{ width: `${(toHandN / barTotal) * 100}%` }} /> : null}
                      {sendingN > 0 ? <i className="block h-full bg-[var(--chart-muted)]" style={{ width: `${(sendingN / barTotal) * 100}%` }} /> : null}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-2.5 text-body-xs text-content-secondary">
                      {remisN > 0 ? <span>{t('exp.livreur.remis', { n: remisN })}</span> : null}
                      {toHandN > 0 ? <span>{t('exp.livreur.toHand', { n: toHandN })}</span> : null}
                      {sendingN > 0 ? <span>{t('exp.livreur.sending', { n: sendingN })}</span> : null}
                    </div>
                  </div>
                  <div className="text-end tabular-nums">
                    <div className="text-body-md font-semibold">{g.orderCount}</div>
                    <div className="text-body-xs text-content-secondary">{t('exp.livreur.colisLabel')}</div>
                  </div>
                  <div className="text-end tabular-nums">
                    <div className="text-body-md font-semibold">{formatMoney(g.totalCod, g.currency).replace(/\s*TND$/, '')}</div>
                    <div className="text-body-xs text-content-secondary">{t('exp.livreur.codLabel')}</div>
                  </div>
                  <div className="flex justify-end">
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-badge',
                        g.anyOpen ? 'bg-caution-soft text-caution-strong' : 'bg-info-soft text-info-strong',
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
                <div className="border-t border-surface-border-subtle bg-surface-secondary">

                <ul className="divide-y divide-surface-border-subtle">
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
                              className="inline-flex w-full items-center gap-1.5 text-start text-body-md text-content-secondary"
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
            <article key={`pending-${g.carrierId}`} className="flex items-center gap-3 border-t border-surface-border-subtle p-3">
              <LivreurLogo carrierKey={g.carrierKey} size="sm" />
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-body-md tracking-tight">{g.name}</h3>
                <p className="flex items-center gap-1 text-body-sm text-caution-strong">
                  <Spinner className="size-3" />
                  {t('exp.card.inProgress', { count: g.count })}
                </p>
              </div>
              <Truck className="size-5 text-content-secondary" aria-hidden />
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
        'mt-2 border-t border-surface-border-subtle pt-2 first:mt-0 first:border-t-0 first:pt-0',
        highlightManifestId && card.manifestId === highlightManifestId && 'rounded-md bg-primary/5 px-2 py-1',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-body-md text-content">
            {pickupN != null ? t('exp.pickup.n', { n: pickupN }) : card.ref}
            {meta ? <span className="ms-2 font-normal text-content-secondary">{meta}</span> : null}
          </p>
          <p className="text-body-sm text-content-secondary">
            {t(card.orderCount === 1 ? 'exp.card.meta.one' : 'exp.card.meta', {
              count: card.orderCount,
              amount: formatMoney(card.totalCod, card.currency),
            })}
          </p>
          <p className="text-body-sm tabular-nums text-content-secondary">
            {t('exp.card.progress', { scanned, total: card.orderCount, remis })}
          </p>
          {pickupN != null ? (
            <p className="font-mono text-body-xs text-content-secondary" dir="ltr">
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
    <section className="border-t border-surface-border-subtle px-3.5 py-2.5">
      <button
        type="button"
        className="flex w-full items-center gap-1.5 text-start text-body-md text-content"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        {expanded ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4 rtl:rotate-180" aria-hidden />}
        {t('exp.history.title')}
      </button>
      {expanded ? (
        <div className="mt-2 space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-content-secondary" aria-hidden />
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
            <span className="text-body-sm text-content-secondary">{t('exp.history.rangeSep')}</span>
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
                <div key={i} className="flex h-12 items-center gap-3 rounded-xl bg-surface-secondary px-3">
                  <SkeletonBar width={140} />
                  <SkeletonBar width={96} className="ms-auto" />
                </div>
              ))}
            </div>
          ) : q.isError ? (
            <p className="text-body-md text-critical-strong">{t('exp.history.error')}</p>
          ) : rows.length === 0 ? (
            <p className="text-body-md text-content-secondary">{t('exp.history.empty')}</p>
          ) : (
            <ul className="space-y-1.5">
              {rows.map((r) => (
                <li
                  key={r.manifestId}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl bg-surface-secondary px-3 py-2',
                    highlightManifestId === r.manifestId && 'ring-2 ring-primary',
                  )}
                >
                  <LivreurLogo carrierKey={r.carrier?.carrierKey ?? 'none'} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 text-body-md">
                      <span className="truncate font-medium">{r.carrier?.name ?? r.carrierLabel ?? '—'}</span>
                      <span className="font-mono text-body-xs text-content-secondary" dir="ltr">
                        {r.code}
                      </span>
                    </div>
                    <div className="truncate text-body-sm tabular-nums text-content-secondary">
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
