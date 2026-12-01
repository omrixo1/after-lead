import { useEffect, useMemo, useRef, useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ArrowLeft, Search, X } from 'lucide-react'

import { Button, Checkbox, Input, PageHeader, toast } from '@afterlead/ui'
import { formatMoney } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { ExpeditionLotParcelsSkeleton } from '@/components/skeletons/page-skeletons'
import {
  fetchLotParcels,
  type ExpeditionParcel,
  type LotParcelsFilter,
} from '@/lib/expedition-api'
import { fetchScanMissing, fetchScanState } from '@/lib/scan-dispatch-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { cancelShipment } from '@/lib/shipping-api'
import type { OrderStatusApi } from '@/lib/orders-api'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { cleanRef } from '@/pages/orders/label-scan-view'

const FILTERS: Array<{ id: LotParcelsFilter | 'all'; key: MessageKey }> = [
  { id: 'all', key: 'exp.parcels.filter.all' },
  { id: 'toHand', key: 'exp.parcels.filter.toHand' },
  { id: 'handed', key: 'exp.parcels.filter.handed' },
  { id: 'missing', key: 'exp.parcels.filter.missing' },
  { id: 'cancelled', key: 'exp.parcels.filter.cancelled' },
  { id: 'carrierError', key: 'exp.parcels.filter.carrierError' },
]

const ROW_H = 44

type Row = {
  orderId: string
  ref: string
  customerName: string
  governorate: string | null
  cod: number
  currency: string
  status: string
  trackingNumber?: string | null
  carrierRef?: string | null
  lastError?: string | null
}

/**
 * Dedicated Expédition parcel list: lot parcels (paginated + virtualized) or station « Voir tout »
 * (`scope=missing|batch`).
 */
export function ExpeditionLotParcelsPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const navigate = useNavigate()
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
        return { total: q.trim() ? items.length : res.total, items, next: null as string | null, title: t('exp.toScan.title') }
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
          governorate: i.governorate,
          cod: i.cod,
          currency: i.currency,
          status: i.status,
          trackingNumber: null,
          carrierRef: null,
          lastError: i.lastError ?? i.issue?.code ?? null,
        }))
      return { total: items.length, items, next: null as string | null, title: t('exp.toSend.title') }
    },
    initialPageParam: null as string | null,
    getNextPageParam: () => null,
    enabled: Boolean(token && scope && viewScope),
  })

  const lotMeta = lotQ.data?.pages[0]
  const rows: Row[] = useMemo(() => {
    if (isLot) {
      return (lotQ.data?.pages.flatMap((p) => p.items) ?? []).map((p: ExpeditionParcel) => ({
        orderId: p.orderId,
        ref: p.ref,
        customerName: p.customerName,
        governorate: p.governorate,
        cod: p.cod,
        currency: p.currency,
        status: p.status,
        trackingNumber: p.trackingNumber,
        carrierRef: p.carrierRef,
        lastError: p.lastError ?? null,
      }))
    }
    return (stationQ.data?.pages.flatMap((p) => p.items) ?? []) as Row[]
  }, [isLot, lotQ.data, stationQ.data])

  const total = isLot ? (lotMeta?.total ?? 0) : (stationQ.data?.pages[0]?.total ?? 0)
  const title = isLot
    ? lotMeta
      ? t('exp.parcels.titleLot', { ref: lotMeta.lotRef })
      : t('exp.parcels.title')
    : stationQ.data?.pages[0]?.title ?? t('exp.parcels.title')

  const parentRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_H,
    overscan: 12,
  })

  // Infinite scroll for lot pages
  useEffect(() => {
    if (!isLot || !lotQ.hasNextPage || lotQ.isFetchingNextPage) return
    const items = virtualizer.getVirtualItems()
    const last = items[items.length - 1]
    if (last && last.index >= rows.length - 20) void lotQ.fetchNextPage()
  }, [virtualizer.getVirtualItems(), rows.length, isLot, lotQ]) // eslint-disable-line react-hooks/exhaustive-deps

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [selectAllMatching, setSelectAllMatching] = useState(false)
  const pageIds = useMemo(() => rows.map((r) => r.orderId), [rows])
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id))

  function togglePage() {
    setSelectAllMatching(false)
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

  async function onBulkCancel() {
    if (!token) return
    const ids = selectAllMatching ? rows.map((r) => r.orderId) : [...selected]
    if (ids.length === 0) return
    let ok = 0
    let fail = 0
    for (const id of ids) {
      const row = rows.find((r) => r.orderId === id)
      if (!row) continue
      try {
        await cancelShipment(token, id, row.status as OrderStatusApi)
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
  }

  const loading = isLot ? lotQ.isPending : stationQ.isPending
  const error = isLot ? lotQ.isError : stationQ.isError

  if (loading && rows.length === 0) {
    return (
      <div className="p-4">
        <ExpeditionLotParcelsSkeleton />
      </div>
    )
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1400px] flex-col gap-3 p-3 sm:p-4">
      <PageHeader
        className="mb-0"
        title={title}
        meta={
          <span className="text-[13px] tabular-nums text-neutral-500">
            {t(total === 1 ? 'exp.parcels.count.one' : 'exp.parcels.count', { count: total })}
          </span>
        }
        actions={
          <Button type="button" variant="secondary" size="sm" onClick={() => navigate('/app/orders/expedition')}>
            <ArrowLeft className="rtl:rotate-180" />
            {t('exp.parcels.back')}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-neutral-400" aria-hidden />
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
                </button>
              )
            })
          : null}
      </div>

      {selected.size > 0 || selectAllMatching ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[13px] dark:border-sky-900 dark:bg-sky-950/40">
          <span className="font-semibold">
            {selectAllMatching
              ? t('exp.parcels.selectAllMatching', { count: total })
              : t('exp.parcels.selected', { count: selected.size })}
          </span>
          {!selectAllMatching && selected.size >= pageIds.length && total > pageIds.length ? (
            <button
              type="button"
              className="font-semibold text-sky-800 underline-offset-2 hover:underline dark:text-sky-200"
              onClick={() => setSelectAllMatching(true)}
            >
              {t('exp.parcels.selectAllN', { count: total })}
            </button>
          ) : null}
          <Button type="button" size="sm" variant="secondary" onClick={() => void onBulkCancel()}>
            {t('exp.parcels.bulkCancel')}
          </Button>
          <button
            type="button"
            className="ms-auto inline-flex items-center gap-1 text-neutral-600 hover:text-neutral-900 dark:text-neutral-300"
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

      {error ? (
        <p className="text-[13px] text-red-600">{t('exp.error.load')}</p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-neutral-200 px-4 py-10 text-center text-[13px] text-neutral-500 dark:border-neutral-800">
          {t('exp.parcels.empty')}
        </p>
      ) : (
        <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
          <div className="sticky top-0 z-10 grid grid-cols-[2rem_5rem_minmax(0,1fr)_6rem_5.5rem_5rem] gap-2 border-b border-neutral-200 bg-neutral-50 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900">
            <Checkbox checked={allPageSelected} onCheckedChange={() => togglePage()} aria-label={t('exp.parcels.selectPage')} />
            <span>{t('exp.parcels.col.ref')}</span>
            <span>{t('exp.parcels.col.customer')}</span>
            <span>{t('exp.parcels.col.gov')}</span>
            <span className="text-end">{t('exp.parcels.col.cod')}</span>
            <span>{t('exp.parcels.col.status')}</span>
          </div>
          <div ref={parentRef} className="max-h-[calc(100vh-14rem)] overflow-auto">
            <div style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}>
              {virtualizer.getVirtualItems().map((v) => {
                const row = rows[v.index]!
                return (
                  <div
                    key={row.orderId}
                    className={cn(
                      'absolute left-0 top-0 grid w-full grid-cols-[2rem_5rem_minmax(0,1fr)_6rem_5.5rem_5rem] items-center gap-2 border-b border-neutral-100 px-3 text-[13px] dark:border-neutral-800',
                      selected.has(row.orderId) || selectAllMatching ? 'bg-sky-50/80 dark:bg-sky-950/30' : 'bg-white dark:bg-neutral-950',
                      row.lastError && 'bg-red-50/80 dark:bg-red-950/30',
                    )}
                    style={{ height: v.size, transform: `translateY(${v.start}px)` }}
                  >
                    <Checkbox
                      checked={selectAllMatching || selected.has(row.orderId)}
                      onCheckedChange={() => toggleOne(row.orderId)}
                      aria-label={t('exp.parcels.selectOne')}
                    />
                    <Link
                      to={`/app/orders?order=${encodeURIComponent(row.orderId)}`}
                      className="font-mono font-bold hover:underline"
                    >
                      #{cleanRef(row.ref)}
                    </Link>
                    <span className="min-w-0 truncate font-medium">{row.customerName}</span>
                    <span className="truncate text-neutral-500">{row.governorate ?? '—'}</span>
                    <span className="text-end tabular-nums font-semibold">{formatMoney(row.cod, row.currency)}</span>
                    <span className="truncate text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">{row.status}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
