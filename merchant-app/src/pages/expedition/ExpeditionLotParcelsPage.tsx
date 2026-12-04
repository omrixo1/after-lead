import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Check, FileText, Printer, Search, X } from 'lucide-react'

import { Button, Checkbox, ConfirmDialog, Input, toast } from '@afterlead/ui'
import { formatMoney, shortLabelCode } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import {
  StickyChromeFrame,
  StickyTableShell,
  useStickyTableChrome,
} from '@/components/layout/StickyTableShell'
import { LivreurLogo } from '@/components/livreur/LivreurLogo'
import { ExpeditionLotParcelsSkeleton } from '@/components/skeletons/page-skeletons'
import {
  fetchLotParcels,
  type ExpeditionBag,
  type ExpeditionParcel,
  type LotParcelsFilter,
  type LotParcelsPage,
} from '@/lib/expedition-api'
import { formatAppTime } from '@/lib/date-format'
import { fetchScanMissing, fetchScanState } from '@/lib/scan-dispatch-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { cancelShipment, printLabelsFromClick } from '@/lib/shipping-api'
import { handOverLot } from '@/lib/shipping-lots-api'
import type { OrderStatusApi } from '@/lib/orders-api'
import { shortDate } from '@/lib/tunis-day'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { parcelStatusChip } from '@/lib/expedition-parcel-status'
import { bagsFormat, cleanRef } from '@/pages/orders/label-scan-view'
import { printManifestPdf } from '@/pages/expedition/print-manifest'

const FILTERS: Array<{ id: LotParcelsFilter | 'all'; key: MessageKey }> = [
  { id: 'all', key: 'exp.parcels.filter.all' },
  { id: 'toHand', key: 'exp.parcels.filter.toHand' },
  { id: 'handed', key: 'exp.parcels.filter.handed' },
  { id: 'missing', key: 'exp.parcels.filter.missing' },
  { id: 'cancelled', key: 'exp.parcels.filter.cancelled' },
  { id: 'carrierError', key: 'exp.parcels.filter.carrierError' },
]

const ROW_H = 48
const COLS =
  'grid-cols-[2rem_5rem_minmax(8rem,1.2fr)_7.5rem_6.5rem_5.5rem_minmax(6rem,0.9fr)_4.5rem_5.5rem_7rem]'

type Row = {
  orderId: string
  ref: string
  customerName: string
  customerPhone?: string | null
  governorate: string | null
  cod: number
  currency: string
  status: string
  cancelled?: boolean
  trackingNumber?: string | null
  carrierRef?: string | null
  lastError?: string | null
  syncedAt?: string | null
  bags?: ExpeditionBag[]
  labelVersion?: number
}

function parcelTrackingDisplay(row: Row, carrierKey: string | null | undefined): string {
  const key = carrierKey ?? 'none'
  if (key === 'internal' || key === 'none') {
    return shortLabelCode({
      externalNumber: row.ref,
      id: row.orderId,
      version: row.labelVersion ?? 1,
    })
  }
  let tracking = (row.carrierRef?.trim() || row.trackingNumber?.trim() || '').replace(/^#/, '')
  if (/^AL-AL/.test(tracking)) tracking = tracking.replace(/^AL-/, '')
  return tracking
}

/**
 * Dedicated Expédition parcel list: lot parcels (paginated + virtualized) or station « Voir tout ».
 */
export function ExpeditionLotParcelsPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const { can } = useMyAccess(token)
  const canHandOver = can('manifests.manage')
  const { lotId } = useParams<{ lotId: string }>()
  const [params, setParams] = useSearchParams()
  const viewScope = (params.get('scope') as 'missing' | 'batch' | null) || null
  const isLot = Boolean(lotId) && !viewScope

  const q = params.get('q') ?? ''
  const filter = (params.get('filter') as LotParcelsFilter | null) || null
  const [search, setSearch] = useState(q)
  useEffect(() => {
    const id = window.setTimeout(() => {
      const next = new URLSearchParams(params)
      if (search.trim()) next.set('q', search.trim())
      else next.delete('q')
      setParams(next, { replace: true })
    }, 250)
    return () => window.clearTimeout(id)
  }, [search]) // eslint-disable-line react-hooks/exhaustive-deps

  const lotQ = useInfiniteQuery({
    queryKey:
      scope && lotId && isLot
        ? [...queryKeys.orders.all(scope), 'lotParcels', lotId, q, filter]
        : ['orders', 'lotParcels', 'idle'],
    queryFn: ({ pageParam }) =>
      fetchLotParcels(token!, lotId!, {
        take: 100,
        cursor: pageParam,
        q: q || undefined,
        filter: filter || undefined,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    enabled: Boolean(token && scope && lotId && isLot),
  })

  const stationQ = useInfiniteQuery({
    queryKey:
      scope && viewScope
        ? [...queryKeys.orders.all(scope), 'expParcelsScope', viewScope, q]
        : ['orders', 'expParcelsScope', 'idle'],
    queryFn: async () => {
      if (viewScope === 'missing') {
        const res = await fetchScanMissing(token!)
        const items = res.items.filter((i) => {
          if (!q.trim()) return true
          const needle = q.trim().toLowerCase()
          return (
            i.ref.toLowerCase().includes(needle) ||
            i.customerName.toLowerCase().includes(needle) ||
            (i.governorate ?? '').toLowerCase().includes(needle)
          )
        })
        return {
          total: q.trim() ? items.length : res.total,
          filteredTotalCod: items.reduce((s, i) => s + i.cod, 0),
          items: items as Row[],
          next: null as string | null,
          title: t('exp.toScan.title'),
        }
      }
      const state = await fetchScanState(token!)
      const items = state.items
        .filter((i) => i.status === 'SCANNED' || i.status === 'FAILED')
        .filter((i) => {
          if (!q.trim()) return true
          const needle = q.trim().toLowerCase()
          return i.ref.toLowerCase().includes(needle) || i.customerName.toLowerCase().includes(needle)
        })
        .map((i) => ({
          orderId: i.orderId,
          ref: i.ref,
          customerName: i.customerName,
          customerPhone: i.customerPhone,
          governorate: i.governorate,
          cod: i.cod,
          currency: i.currency,
          status: i.status,
          trackingNumber: i.trackingNumber,
          carrierRef: null,
          lastError: i.lastError ?? i.issue?.code ?? null,
          syncedAt: null,
          bags: i.bags,
        }))
      return {
        total: items.length,
        filteredTotalCod: items.reduce((s, i) => s + i.cod, 0),
        items,
        next: null as string | null,
        title: t('exp.toSend.title'),
      }
    },
    initialPageParam: null as string | null,
    getNextPageParam: () => null,
    enabled: Boolean(token && scope && viewScope),
  })

  const lotMeta: LotParcelsPage | undefined = lotQ.data?.pages[0]
  const rows: Row[] = useMemo(() => {
    if (isLot) {
      return (lotQ.data?.pages.flatMap((p) => p.items) ?? []).map((p: ExpeditionParcel) => ({
        orderId: p.orderId,
        ref: p.ref,
        customerName: p.customerName,
        customerPhone: p.customerPhone,
        governorate: p.governorate,
        cod: p.cod,
        currency: p.currency,
        status: p.status,
        cancelled: p.cancelled,
        trackingNumber: p.trackingNumber,
        carrierRef: p.carrierRef,
        lastError: p.lastError ?? null,
        syncedAt: p.syncedAt ?? null,
        bags: p.bags,
        labelVersion: p.labelVersion,
      }))
    }
    return (stationQ.data?.pages.flatMap((p) => p.items) ?? []) as Row[]
  }, [isLot, lotQ.data, stationQ.data])

  const total = isLot ? (lotMeta?.total ?? 0) : (stationQ.data?.pages[0]?.total ?? 0)
  const filteredCod = isLot
    ? (lotMeta?.filteredTotalCod ?? rows.reduce((s, r) => s + r.cod, 0))
    : (stationQ.data?.pages[0]?.filteredTotalCod ?? rows.reduce((s, r) => s + r.cod, 0))
  const currency = lotMeta?.currency ?? rows[0]?.currency ?? 'TND'
  const lotHanded = Boolean(lotMeta?.handed)

  const chrome = useStickyTableChrome()
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_H,
    overscan: 12,
  })

  useEffect(() => {
    if (!isLot || !lotQ.hasNextPage || lotQ.isFetchingNextPage) return
    const items = virtualizer.getVirtualItems()
    const last = items[items.length - 1]
    if (last && last.index >= rows.length - 20) void lotQ.fetchNextPage()
  }, [virtualizer.getVirtualItems(), rows.length, isLot, lotQ]) // eslint-disable-line react-hooks/exhaustive-deps

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [selectAllMatching, setSelectAllMatching] = useState(false)
  const [busy, setBusy] = useState<'cancel' | 'hand' | 'reprint' | 'manifest' | 'lotHand' | null>(null)
  const [ask, setAsk] = useState<'cancel' | 'hand' | 'lotHand' | null>(null)
  const pageIds = useMemo(() => rows.map((r) => r.orderId), [rows])
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id) || selectAllMatching)

  function togglePage() {
    if (selectAllMatching) {
      setSelectAllMatching(false)
      setSelected(new Set())
      return
    }
    setSelected((prev) => {
      const next = new Set(prev)
      if (allPageSelected) for (const id of pageIds) next.delete(id)
      else for (const id of pageIds) next.add(id)
      return next
    })
  }

  function toggleOne(id: string) {
    setSelectAllMatching(false)
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function resolveTargetIds(): Promise<string[]> {
    if (!selectAllMatching) return [...selected]
    if (!isLot || !token || !lotId) return rows.map((r) => r.orderId)
    const ids: string[] = []
    let cursor: string | null = null
    for (;;) {
      const page = await fetchLotParcels(token, lotId, {
        take: 100,
        cursor,
        q: q || undefined,
        filter: filter || undefined,
      })
      for (const it of page.items) ids.push(it.orderId)
      if (!page.next) break
      cursor = page.next
    }
    return ids
  }

  async function onBulkCancel() {
    if (!token) return
    setBusy('cancel')
    try {
      const ids = await resolveTargetIds()
      let ok = 0
      let fail = 0
      for (const id of ids) {
        const row = rows.find((r) => r.orderId === id)
        try {
          await cancelShipment(token, id, (row?.status ?? 'READY_TO_SHIP') as OrderStatusApi)
          ok += 1
        } catch {
          fail += 1
        }
      }
      if (ok) toast.success(t('exp.parcels.bulkCancelDone', { count: ok }))
      if (fail) toast.warning(t('exp.parcels.bulkCancelFail', { count: fail }))
      setSelected(new Set())
      setSelectAllMatching(false)
      if (isLot) void lotQ.refetch()
      else void stationQ.refetch()
    } finally {
      setBusy(null)
      setAsk(null)
    }
  }

  async function onBulkHandOver() {
    if (!token || !lotId || !isLot) return
    setBusy('hand')
    try {
      const ids = await resolveTargetIds()
      const res = await handOverLot(token, lotId, { scannedOrderIds: ids, detachMissing: true })
      toast.success(t('exp.parcels.bulkHandOverDone', { count: res.handedOver }))
      if (res.missing?.length) toast.warning(t('exp.parcels.status.missing') + ` · ${res.missing.length}`)
      setSelected(new Set())
      setSelectAllMatching(false)
      void lotQ.refetch()
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('lot.handOverError'))
    } finally {
      setBusy(null)
      setAsk(null)
    }
  }

  async function onBulkReprint() {
    if (!token) return
    setBusy('reprint')
    try {
      const ids = await resolveTargetIds()
      await printLabelsFromClick(token, ids)
      toast.success(t('exp.parcels.bulkReprint'))
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('exp.error.load'))
    } finally {
      setBusy(null)
    }
  }

  async function onLotManifest() {
    if (!token || !lotId) return
    setBusy('manifest')
    try {
      await printManifestPdf(token, lotId, t('exp.manifest.downloaded'))
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('lot.printError'))
    } finally {
      setBusy(null)
    }
  }

  async function onLotHandOver() {
    if (!token || !lotId || !lotMeta) return
    setBusy('lotHand')
    try {
      const res = await handOverLot(token, lotId)
      toast.success(
        t('lot.handOverDone', {
          count: res.handedOver,
          carrier: lotMeta.carrier?.name ?? lotMeta.lotRef,
        }),
      )
      void lotQ.refetch()
    } catch (e) {
      toast.error(e instanceof Error && e.message ? e.message : t('lot.handOverError'))
    } finally {
      setBusy(null)
      setAsk(null)
    }
  }

  const loading = isLot ? lotQ.isPending : stationQ.isPending
  const error = isLot ? lotQ.isError : stationQ.isError
  const selectedCount = selectAllMatching ? total : selected.size

  if (loading && rows.length === 0) {
    return (
      <div className="p-4">
        <ExpeditionLotParcelsSkeleton />
      </div>
    )
  }

  const toolbar = (
    <div
      ref={chrome.toolbarRowRef}
      className="flex flex-col gap-2 border-b border-neutral-200 bg-card px-3 py-2.5 dark:border-neutral-800"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search
            className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-neutral-400"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('exp.parcels.search')}
            aria-label={t('exp.parcels.search')}
            className="ps-8"
          />
        </div>
        {isLot
          ? FILTERS.map((f) => {
              const active = (f.id === 'all' && !filter) || filter === f.id
              const counts = lotMeta?.filterCounts
              const n =
                f.id === 'all'
                  ? counts?.all
                  : f.id === 'toHand'
                    ? counts?.toHand
                    : f.id === 'handed'
                      ? counts?.handed
                      : f.id === 'missing'
                        ? counts?.missing
                        : f.id === 'cancelled'
                          ? counts?.cancelled
                          : f.id === 'carrierError'
                            ? counts?.carrierError
                            : undefined
              return (
                <button
                  key={String(f.id)}
                  type="button"
                  className={cn(
                    'rounded-full px-2.5 py-1 text-[12px] font-semibold',
                    active
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-200',
                  )}
                  onClick={() => {
                    const next = new URLSearchParams(params)
                    if (f.id === 'all') next.delete('filter')
                    else next.set('filter', String(f.id))
                    setParams(next, { replace: true })
                  }}
                >
                  {t(f.key)}
                  {n != null ? ` ${n}` : ''}
                </button>
              )
            })
          : null}
      </div>
      {selectedCount > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-neutral-900 px-3 py-2 text-[13px] font-semibold text-white dark:bg-neutral-100 dark:text-neutral-900">
          <span>
            {selectAllMatching
              ? t('exp.parcels.selectAllMatching', { count: total })
              : t(selectedCount === 1 ? 'exp.parcels.selected.one' : 'exp.parcels.selected', { count: selectedCount })}
          </span>
          {!selectAllMatching && total > selectedCount ? (
            <button
              type="button"
              className="font-semibold text-sky-300 underline-offset-2 hover:underline dark:text-sky-700"
              onClick={() => setSelectAllMatching(true)}
            >
              {t('exp.parcels.selectAllN', { count: total })}
            </button>
          ) : null}
          <span className="flex-1" />
          <Button type="button" size="sm" variant="secondary" loading={busy === 'reprint'} onClick={() => void onBulkReprint()}>
            <Printer />
            {t('exp.parcels.bulkReprint')}
          </Button>
          {isLot && canHandOver ? (
            <Button type="button" size="sm" loading={busy === 'hand'} onClick={() => setAsk('hand')}>
              <Check />
              {t('exp.parcels.bulkHandOver')}
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="secondary" loading={busy === 'cancel'} onClick={() => setAsk('cancel')}>
            {t('exp.parcels.bulkCancel')}
          </Button>
          <button
            type="button"
            className="inline-flex items-center gap-1 opacity-80 hover:opacity-100"
            onClick={() => {
              setSelected(new Set())
              setSelectAllMatching(false)
            }}
          >
            <X className="size-3.5" aria-hidden />
            {t('common.cancel')}
          </button>
        </div>
      ) : null}
    </div>
  )

  let listBody: ReactNode
  if (error) {
    listBody = <p className="text-[13px] text-red-600">{t('exp.error.load')}</p>
  } else if (rows.length === 0) {
    listBody = (
      <p className="rounded-xl border border-neutral-200 px-4 py-10 text-center text-[13px] text-neutral-500 dark:border-neutral-800">
        {t('exp.parcels.empty')}
      </p>
    )
  } else {
    listBody = (
      <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
        <StickyChromeFrame chrome={chrome} toolbar={toolbar}>
          <div
            data-dt-column-header
            className={cn(
              'grid gap-2 border-b border-neutral-200 bg-neutral-50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900',
              COLS,
            )}
          >
            <Checkbox checked={allPageSelected} onCheckedChange={() => togglePage()} aria-label={t('exp.parcels.selectPage')} />
            <span>{t('exp.parcels.col.ref')}</span>
            <span>{t('exp.parcels.col.customer')}</span>
            <span>{t('exp.parcels.col.phone')}</span>
            <span>{t('exp.parcels.col.gov')}</span>
            <span>{t('exp.parcels.col.pack')}</span>
            <span>{t('exp.parcels.col.tracking')}</span>
            <span>{t('exp.parcels.col.time')}</span>
            <span className="text-end">{t('exp.parcels.col.cod')}</span>
            <span>{t('exp.parcels.col.status')}</span>
          </div>
        </StickyChromeFrame>
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
          {virtualizer.getVirtualItems().map((v) => {
            const row = rows[v.index]!
            const chip = parcelStatusChip(row, lotHanded)
            const tracking = parcelTrackingDisplay(row, lotMeta?.carrier?.carrierKey)
            return (
              <div
                key={row.orderId}
                className={cn(
                  'absolute left-0 top-0 grid w-full items-center gap-2 border-b border-neutral-100 px-3 text-[13px] dark:border-neutral-800',
                  COLS,
                  selected.has(row.orderId) || selectAllMatching ? 'bg-sky-50/80 dark:bg-sky-950/30' : 'bg-white dark:bg-neutral-950',
                  row.lastError && 'bg-red-50/60 dark:bg-red-950/20',
                )}
                style={{ height: v.size, transform: `translateY(${v.start}px)` }}
              >
                <Checkbox
                  checked={selectAllMatching || selected.has(row.orderId)}
                  onCheckedChange={() => toggleOne(row.orderId)}
                  aria-label={t('exp.parcels.selectOne')}
                />
                <Link to={`/app/orders?order=${encodeURIComponent(row.orderId)}`} className="font-mono font-bold hover:underline">
                  #{cleanRef(row.ref)}
                </Link>
                <span className="min-w-0 truncate font-medium">{row.customerName}</span>
                <span className="whitespace-nowrap tabular-nums text-neutral-600 dark:text-neutral-300" dir="ltr">
                  {row.customerPhone ?? '—'}
                </span>
                <span className="truncate text-neutral-500">{row.governorate ?? '—'}</span>
                <span className="truncate text-neutral-500">{bagsFormat(t, row.bags ?? [])}</span>
                <span className="truncate font-mono text-[12px] text-neutral-600 dark:text-neutral-300" dir="ltr">
                  {tracking || '—'}
                </span>
                <span className="truncate tabular-nums text-neutral-500">
                  {row.syncedAt ? formatAppTime(row.syncedAt) : '—'}
                </span>
                <span className="whitespace-nowrap text-end tabular-nums font-semibold">
                  {formatMoney(row.cod, row.currency)}
                </span>
                <span className={cn('truncate rounded-full px-2 py-0.5 text-[11px] font-semibold', chip.className)}>{t(chip.key)}</span>
              </div>
            )
          })}
        </div>
        <footer className="border-t border-neutral-200 bg-neutral-50 px-3 py-2 text-[13px] font-semibold tabular-nums dark:border-neutral-800 dark:bg-neutral-900">
          {t('exp.parcels.footerRange', {
            from: rows.length ? 1 : 0,
            to: rows.length,
            total,
            amount: formatMoney(filteredCod, currency),
          })}
        </footer>
      </div>
    )
  }

  return (
    <StickyTableShell
      className="h-full min-h-0"
      scrollRef={scrollRef}
      contentClassName="mx-auto flex w-full max-w-[1600px] flex-col gap-3 p-3 sm:p-4"
    >
      <nav className="flex flex-wrap items-center gap-1.5 text-[13px] text-neutral-500">
        <Link to="/app/orders/expedition" className="font-medium hover:underline">
          {t('exp.parcels.crumb')}
        </Link>
        {isLot && lotMeta?.carrier?.name ? (
          <>
            <span aria-hidden>/</span>
            <span className="font-semibold text-neutral-700 dark:text-neutral-200">{lotMeta.carrier.name}</span>
          </>
        ) : null}
        <span aria-hidden>/</span>
        <span className="font-mono font-semibold text-neutral-800 dark:text-neutral-100" dir="ltr">
          {isLot ? (lotMeta?.lotRef ?? '…') : (stationQ.data?.pages[0]?.title ?? t('exp.parcels.title'))}
        </span>
      </nav>

      {isLot && lotMeta ? (
        <header className="flex flex-wrap items-start gap-3 rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
          <LivreurLogo carrierKey={lotMeta.carrier?.carrierKey ?? 'none'} size="md" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[17px] font-extrabold tracking-tight">{lotMeta.carrier?.name ?? lotMeta.lotRef}</h1>
            <p className="text-[13px] text-neutral-500">
              {lotMeta.day ? shortDate(lotMeta.day) : null}
              {lotMeta.day ? ' · ' : null}
              <span className="font-mono" dir="ltr">
                {lotMeta.lotRef}
              </span>
            </p>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <b className="block text-[16px] tabular-nums">{lotMeta.orderCount ?? lotMeta.total}</b>
                <span className="text-[12px] text-neutral-500">{t('exp.livreur.colisLabel')}</span>
              </div>
              <div>
                <b className="block text-[16px] tabular-nums">{formatMoney(lotMeta.totalCod ?? 0, lotMeta.currency ?? currency)}</b>
                <span className="text-[12px] text-neutral-500">{t('exp.parcels.col.cod')}</span>
              </div>
              <div>
                <b className="block text-[16px] tabular-nums">
                  {lotMeta.scannedCount ?? lotMeta.orderCount ?? 0}/{lotMeta.orderCount ?? lotMeta.total}
                </b>
                <span className="text-[12px] text-neutral-500">{t('exp.station.sessionScanned')}</span>
              </div>
              <div>
                <b className="block text-[16px] tabular-nums">{lotMeta.remisCount ?? 0}</b>
                <span className="text-[12px] text-neutral-500">{t('exp.counter.handed')}</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="sm" loading={busy === 'manifest'} onClick={() => void onLotManifest()}>
              <FileText />
              {t('exp.card.manifest')}
            </Button>
            {!lotMeta.handed && canHandOver ? (
              <Button type="button" size="sm" loading={busy === 'lotHand'} onClick={() => setAsk('lotHand')}>
                <Check />
                {t('exp.card.handOver')}
              </Button>
            ) : null}
          </div>
        </header>
      ) : null}

      {error || rows.length === 0 ? toolbar : null}
      {listBody}

      <ConfirmDialog
        open={ask === 'cancel'}
        onOpenChange={(o) => {
          if (!o && !busy) setAsk(null)
        }}
        title={t('exp.parcels.bulkCancel')}
        description={t('exp.parcels.bulkCancelConfirm', { count: selectedCount })}
        confirmLabel={t('exp.parcels.bulkCancel')}
        cancelLabel={t('common.cancel')}
        destructive
        loading={busy === 'cancel'}
        onConfirm={() => void onBulkCancel()}
      />
      <ConfirmDialog
        open={ask === 'hand'}
        onOpenChange={(o) => {
          if (!o && !busy) setAsk(null)
        }}
        title={t('exp.parcels.bulkHandOver')}
        description={t('exp.parcels.bulkHandOverConfirm', { count: selectedCount })}
        confirmLabel={t('exp.parcels.bulkHandOver')}
        cancelLabel={t('common.cancel')}
        loading={busy === 'hand'}
        onConfirm={() => void onBulkHandOver()}
      />
      <ConfirmDialog
        open={ask === 'lotHand'}
        onOpenChange={(o) => {
          if (!o && !busy) setAsk(null)
        }}
        title={t('lot.handOverTitle')}
        description={
          lotMeta
            ? t('exp.livreur.handOverConfirm', {
                count: lotMeta.orderCount ?? lotMeta.total,
                amount: formatMoney(lotMeta.totalCod ?? 0, lotMeta.currency ?? currency),
                carrier: lotMeta.carrier?.name ?? lotMeta.lotRef,
              })
            : undefined
        }
        confirmLabel={t('lot.handOverAction')}
        cancelLabel={t('common.cancel')}
        loading={busy === 'lotHand'}
        onConfirm={() => void onLotHandOver()}
      />
    </StickyTableShell>
  )
}
