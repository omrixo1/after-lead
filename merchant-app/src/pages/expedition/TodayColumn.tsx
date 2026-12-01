import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Check, ChevronDown, ChevronRight, FileText, Search, Truck, X } from 'lucide-react'

import { Button, ConfirmDialog, Input, Skeleton, Spinner, toast } from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { LivreurLogo } from '@/components/livreur/LivreurLogo'
import {
  fetchExpeditionHistory,
  type ExpeditionCard,
  type ExpeditionHistoryItem,
  type ExpeditionParcel,
} from '@/lib/expedition-api'
import { formatAppTime } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import type { OrderStatusApi } from '@/lib/orders-api'
import { queryKeys } from '@/lib/query-keys'
import { postManifestPrinted } from '@/lib/scan-dispatch-api'
import { handOverLot, lotManifest } from '@/lib/shipping-lots-api'
import { cancelShipment, openManifestsPdf, openPendingPdfTab } from '@/lib/shipping-api'
import { isTunisToday, shortDate } from '@/lib/tunis-day'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { bagsFormat, cleanRef } from '@/pages/orders/label-scan-view'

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

function parcelShipLabel(
  parcel: ExpeditionParcel,
  lotHanded: boolean,
): { key: MessageKey; className: string } {
  const s = parcel.status
  if (s === 'DELIVERED' || s === 'PAID') {
    return { key: 'exp.ship.delivered', className: 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200' }
  }
  if (s.startsWith('RETURN')) {
    return { key: 'exp.ship.return', className: 'bg-orange-100 text-orange-900 dark:bg-orange-950/50 dark:text-orange-200' }
  }
  if (lotHanded || s === 'OUT_FOR_DELIVERY' || s === 'SHIPPED') {
    return { key: 'exp.ship.handed', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200' }
  }
  if (s === 'READY_TO_SHIP') {
    return { key: 'exp.ship.sent', className: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200' }
  }
  return {
    key: `workflow.status.${s}` as MessageKey,
    className: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200',
  }
}

function carrierTrackingLabel(
  t: (k: MessageKey, p?: Record<string, string | number>) => string,
  carrierName: string,
  p: ExpeditionParcel,
) {
  const ref = (p.carrierRef?.trim() || p.trackingNumber?.trim() || '').replace(/^#/, '')
  if (!ref) return null
  return t('exp.parcel.carrierTracking', { carrier: carrierName, ref })
}

async function printManifestPdf(
  token: string,
  lotId: string,
  downloadedMessage: string,
) {
  const tab = openPendingPdfTab()
  const { manifestId } = await lotManifest(token, lotId)
  await openManifestsPdf(token, [manifestId], tab, { downloadedMessage })
  void postManifestPrinted(token, manifestId).catch(() => undefined)
}

/**
 * « Aujourd'hui »: one card per livreur with its ramassages inside; late parcels as a red banner on top.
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
  onOpenOrder,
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
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const [askHandOver, setAskHandOver] = useState<{
    lotIds: string[]
    count: number
    carrierName: string
  } | null>(null)
  const [busy, setBusy] = useState<{ key: string; action: 'print' | 'handOver' } | null>(null)
  const [openPickups, setOpenPickups] = useState<Set<string>>(new Set())
  const [lateOpen, setLateOpen] = useState<Set<string>>(new Set())
  const [handedOpen, setHandedOpen] = useState<Set<string>>(new Set())
  const [cancelAsk, setCancelAsk] = useState<{ orderId: string; status: string } | null>(null)
  const [cancelBusy, setCancelBusy] = useState(false)

  const seen = useRef<Set<string> | null>(null)
  const fresh = useMemo(() => {
    const now = new Set(cards.flatMap((c) => c.parcels.map((p) => p.orderId)))
    const out = new Set<string>()
    if (seen.current) for (const id of now) if (!seen.current.has(id)) out.add(id)
    return { now, out }
  }, [cards])
  useEffect(() => {
    seen.current = fresh.now
  }, [fresh])

  const shown = useMemo(
    () => cards.filter((c) => (filter === 'sent' ? !c.handed : filter === 'handed' ? c.handed : true)),
    [cards, filter],
  )
  const groups = useMemo(() => groupByLivreur(shown), [shown])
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

  async function confirmCancelSend() {
    if (!token || !cancelAsk) return
    setCancelBusy(true)
    try {
      await cancelShipment(token, cancelAsk.orderId, cancelAsk.status as OrderStatusApi)
      toast.success(t('orderActions.cancelShipment'))
      setCancelAsk(null)
      onChanged()
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('exp.error.load'))
    } finally {
      setCancelBusy(false)
    }
  }

  /** Open ramassages: set = parcels collapsed. Handed ramassages inside the group: set = parcels expanded. */
  function togglePickup(lotId: string) {
    setOpenPickups((prev) => {
      const next = new Set(prev)
      if (next.has(lotId)) next.delete(lotId)
      else next.add(lotId)
      return next
    })
  }

  function parcelsExpanded(lotId: string, handed: boolean) {
    return handed ? openPickups.has(lotId) : !openPickups.has(lotId)
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold tracking-tight">{t('exp.today.title')}</h2>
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
                    {g.pickups.flatMap((card) =>
                      card.parcels.map((p) => (
                        <ParcelRow
                          key={p.orderId}
                          parcel={p}
                          carrierName={g.carrier.name}
                          lotHanded={card.handed}
                          fresh={false}
                          canCancel={canHandOver && !card.handed}
                          onCancel={() => setCancelAsk({ orderId: p.orderId, status: p.status })}
                          onOpen={() => onOpenOrder?.(p.orderId)}
                        />
                      )),
                    )}
                  </ul>
                ) : null}
              </div>
            )
          })}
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
        <>
          {groups.map((g) => {
            const pendingHere = pending.find((p) => p.carrierId === g.carrier.id)
            return (
              <article key={g.key} className={cn(CARD, 'overflow-hidden animate-in fade-in slide-in-from-top-1')}>
                <header className="flex items-start gap-3 border-b border-neutral-100 px-3 py-3 dark:border-neutral-800">
                  <LivreurLogo carrierKey={g.carrier.carrierKey} size="md" />
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[15px] font-extrabold tracking-tight">{g.carrier.name}</h3>
                    <p className="text-[13px] font-bold tabular-nums text-neutral-800 dark:text-neutral-100">
                      {t(g.orderCount === 1 ? 'exp.card.meta.one' : 'exp.card.meta', {
                        count: g.orderCount,
                        amount: formatMoney(g.totalCod, g.currency),
                      })}
                      {pendingHere ? (
                        <span className="ms-2 inline-flex items-center gap-1 text-[12px] font-semibold text-amber-700 dark:text-amber-300">
                          <Spinner className="size-3" />
                          {t('exp.card.inProgress', { count: pendingHere.count })}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                      g.anyOpen
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
                    )}
                  >
                    {g.anyOpen
                      ? t('exp.chip.toHand')
                      : g.pickups[0]?.handedOverAt
                        ? isTunisToday(g.pickups[0].handedOverAt)
                          ? t('exp.chip.handed', { time: formatAppTime(g.pickups[0].handedOverAt) })
                          : t('exp.chip.handedDay', { date: shortDate(g.pickups[0].handedOverAt) })
                        : t('lot.handOver')}
                  </span>
                </header>

                <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {(() => {
                    const openCards = g.pickups.filter((c) => !c.handed)
                    const handedCards = g.pickups.filter((c) => c.handed)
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
                                    carrierName={g.carrier.name}
                                    pickupN={null}
                                    busy={busy}
                                    canHandOver={canHandOver}
                                    highlightManifestId={highlightManifestId}
                                    fresh={fresh}
                                    parcelsOpen={parcelsExpanded(card.lotId, true)}
                                    onToggleParcels={() => togglePickup(card.lotId)}
                                    onManifest={() => void onManifest(card)}
                                    onHandOver={() =>
                                      setAskHandOver({
                                        lotIds: [card.lotId],
                                        count: card.orderCount,
                                        carrierName: g.carrier.name,
                                      })
                                    }
                                    onCancelParcel={(p) => setCancelAsk({ orderId: p.orderId, status: p.status })}
                                    onOpenOrder={onOpenOrder}
                                  />
                                ))
                              : null}
                          </li>
                        ) : null}
                        {openCards.map((card, idx) => (
                          <li key={card.lotId} className="px-3 py-2.5">
                            <PickupRow
                            card={card}
                            carrierName={g.carrier.name}
                            pickupN={idx + 1}
                            busy={busy}
                            canHandOver={canHandOver}
                            highlightManifestId={highlightManifestId}
                            fresh={fresh}
                            parcelsOpen={parcelsExpanded(card.lotId, false)}
                            onToggleParcels={() => togglePickup(card.lotId)}
                            onManifest={() => void onManifest(card)}
                            onHandOver={() =>
                              setAskHandOver({
                                lotIds: [card.lotId],
                                count: card.orderCount,
                                carrierName: g.carrier.name,
                              })
                            }
                            onCancelParcel={(p) => setCancelAsk({ orderId: p.orderId, status: p.status })}
                            onOpenOrder={onOpenOrder}
                          />
                          </li>
                        ))}
                      </>
                    )
                  })()}
                </ul>
              </article>
            )
          })}
          {ghosts.map((g) => (
            <article key={`pending-${g.carrierId}`} className={cn(CARD, 'flex items-center gap-3 p-3 animate-in fade-in')}>
              <LivreurLogo carrierKey={g.carrierKey} size="md" />
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-[15px] font-extrabold tracking-tight">{g.name}</h3>
                <p className="flex items-center gap-1 text-[12px] font-semibold text-amber-700 dark:text-amber-300">
                  <Spinner className="size-3" />
                  {t('exp.card.inProgress', { count: g.count })}
                </p>
              </div>
              <Truck className="size-5 text-neutral-400" aria-hidden />
            </article>
          ))}
        </>
      )}

      <HistorySection
        highlightManifestId={highlightManifestId}
        autoOpen={!loading && Boolean(highlightManifestId) && !cards.some((c) => c.manifestId === highlightManifestId)}
      />

      <ConfirmDialog
        open={cancelAsk != null}
        onOpenChange={(o) => {
          if (!o && !cancelBusy) setCancelAsk(null)
        }}
        title={t('exp.late.cancelSend')}
        description={t('exp.parcel.cancelConfirm')}
        confirmLabel={t('exp.late.cancelSend')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={cancelBusy}
        onConfirm={() => void confirmCancelSend()}
      />

      <ConfirmDialog
        open={askHandOver != null}
        onOpenChange={(o) => {
          if (!o && !busy) setAskHandOver(null)
        }}
        title={t('lot.handOverTitle')}
        description={
          askHandOver
            ? `${t('exp.late.handOverConfirm', { count: askHandOver.count, carrier: askHandOver.carrierName })} ${t('lot.handOverHint')}`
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
  carrierName,
  pickupN,
  busy,
  canHandOver,
  highlightManifestId,
  fresh,
  parcelsOpen,
  onToggleParcels,
  onManifest,
  onHandOver,
  onCancelParcel,
  onOpenOrder,
}: {
  card: ExpeditionCard
  carrierName: string
  pickupN: number | null
  busy: { key: string; action: 'print' | 'handOver' } | null
  canHandOver: boolean
  highlightManifestId: string | null
  fresh: { out: Set<string> }
  parcelsOpen: boolean
  onToggleParcels: () => void
  onManifest: () => void
  onHandOver: () => void
  onCancelParcel: (p: ExpeditionParcel) => void
  onOpenOrder?: (orderId: string) => void
}) {
  const { t } = useI18n()
  const isBusy = busy?.key === card.lotId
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
          {pickupN != null ? (
            <p className="font-mono text-[11px] text-neutral-400" dir="ltr">
              {card.ref}
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={isBusy && busy?.action === 'print'}
          disabled={busy != null}
          onClick={onManifest}
        >
          <FileText />
          {t('exp.card.manifest')}
        </Button>
        {!card.handed && canHandOver ? (
          <Button type="button" size="sm" loading={isBusy && busy?.action === 'handOver'} disabled={busy != null} onClick={onHandOver}>
            <Check />
            {t('exp.card.handOver')}
          </Button>
        ) : null}
        <Button type="button" variant="secondary" size="sm" aria-expanded={parcelsOpen} onClick={onToggleParcels}>
          {parcelsOpen ? <ChevronDown className="size-3.5" aria-hidden /> : <ChevronRight className="size-3.5 rtl:rotate-180" aria-hidden />}
          {parcelsOpen ? t('exp.card.hideParcels') : t('exp.card.showParcels')}
        </Button>
      </div>
      {parcelsOpen ? (
        <ul className="mt-2 space-y-1">
          {card.parcels.map((p) => (
            <ParcelRow
              key={p.orderId}
              parcel={p}
              carrierName={carrierName}
              lotHanded={card.handed}
              fresh={fresh.out.has(p.orderId)}
              canCancel={!card.handed && canHandOver}
              onCancel={() => onCancelParcel(p)}
              onOpen={() => onOpenOrder?.(p.orderId)}
            />
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function ParcelRow({
  parcel,
  carrierName,
  lotHanded,
  fresh,
  canCancel,
  onCancel,
  onOpen,
}: {
  parcel: ExpeditionParcel
  carrierName: string
  lotHanded: boolean
  fresh: boolean
  canCancel: boolean
  onCancel: () => void
  onOpen: () => void
}) {
  const { t } = useI18n()
  const tracking = carrierTrackingLabel(t, carrierName, parcel)
  const pack = bagsFormat(t, parcel.bags)
  const chip = parcelShipLabel(parcel, lotHanded)
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[12px] transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/60',
          fresh && 'animate-in fade-in slide-in-from-left-2 bg-emerald-50 dark:bg-emerald-950/30',
        )}
      >
        <span className="w-14 shrink-0 font-mono font-bold">#{cleanRef(parcel.ref)}</span>
        <span className="min-w-0 flex-1 truncate font-medium">{parcel.customerName}</span>
        <span className="shrink-0 text-neutral-500">{pack}</span>
        <span className="shrink-0 tabular-nums font-semibold">{formatMoney(parcel.cod, parcel.currency)}</span>
        {tracking ? (
          <span className="hidden max-w-[9rem] truncate text-neutral-500 sm:inline" dir="ltr" title={tracking}>
            {tracking}
          </span>
        ) : null}
        <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold', chip.className)}>{t(chip.key)}</span>
        {canCancel ? (
          <span
            role="button"
            tabIndex={0}
            className="shrink-0 rounded p-0.5 opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
            title={t('exp.late.cancelSend')}
            aria-label={t('exp.late.cancelSend')}
            onClick={(e) => {
              e.stopPropagation()
              onCancel()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                e.stopPropagation()
                onCancel()
              }
            }}
          >
            <X className="size-3.5" aria-hidden />
          </span>
        ) : null}
      </button>
    </li>
  )
}

/** « Jours précédents »: collapsed; the past manifests, searchable, each reprintable. */
function HistorySection({ highlightManifestId, autoOpen }: { highlightManifestId: string | null; autoOpen: boolean }) {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    if (autoOpen) setExpanded(true)
  }, [autoOpen])
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search.trim()), 300)
    return () => window.clearTimeout(id)
  }, [search])

  const q = useInfiniteQuery({
    queryKey: scope ? queryKeys.orders.shipHistory(scope, debounced, highlightManifestId) : ['orders', 'shipHistory', 'idle'],
    queryFn: ({ pageParam }) =>
      fetchExpeditionHistory(token!, {
        q: debounced,
        before: pageParam,
        manifestId: debounced ? null : highlightManifestId,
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
      const opened = await openManifestsPdf(token, [row.manifestId], tab)
      void opened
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
