import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  useRetainedValue,
  FilterSelect,
  FilterSelectItem,
} from '@afterlead/ui'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  MoreHorizontal,
  Package,
  Printer,
  RefreshCw,
  ScanLine,
  Search,
  Truck,
} from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
import {
  CellDate,
  DataTable,
  DataTableCell,
  DataTableRow,
  isColumnEmpty,
  type DataColumn,
} from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { appDateLocale } from '@/lib/date-format'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { fetchWarehouses, type WarehouseRow } from '@/lib/inventory-api'
import { operationalWarehouses } from '@/lib/wms-warehouse'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  attachOrdersToLot,
  cancelShipmentLot,
  cartonRemoveFromLot,
  closeShipmentLot,
  fetchLotPrintData,
  getShipmentLot,
  listShipmentLots,
  removeOrdersFromLot,
  type ShipmentLotRow,
  type ShipmentLotStatus,
} from '@/lib/shipping-lots-api'
import {
  fetchCarrierAccounts,
  fetchShippingSettings,
  printLabelsFromClick,
  type CarrierAccount,
} from '@/lib/shipping-api'
import { cn } from '@/lib/utils'
import { canManualLotAttach } from '@/pages/orders/assign-to-lot'
import { LotDrawer } from '@/pages/orders/LotDrawer'
import { formatLotCod } from '@/pages/orders/LotGroupHeader'
import { Avatar } from '@/pages/settings/SettingsUsersPage'
import { buildLotLabelHtml, printLotLabelHtml } from '@/print/build-lot-label-html'

const LOT_STATUSES: ShipmentLotStatus[] = [
  'OPEN',
  'CLOSED',
  'HANDED_OVER',
  'DONE',
  'CANCELLED',
]

type DatePreset = 'all' | 'today' | '7d' | '30d'

function startOfLocalDay(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

function inDatePreset(iso: string, preset: DatePreset) {
  if (preset === 'all') return true
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return false
  const start = startOfLocalDay()
  if (preset === 'today') return t >= start
  if (preset === '7d') return t >= start - 6 * 86_400_000
  return t >= start - 29 * 86_400_000
}

function parcelsCell(
  orderCount: number,
  capacity: number | null | undefined,
  boxCount: number,
  t: (k: MessageKey, vars?: Record<string, string | number>) => string,
) {
  const parcels =
    capacity == null || capacity <= 0
      ? t('lots.parcelsCount', { count: orderCount })
      : t('lots.parcelsCountOf', { count: orderCount, capacity })
  if (boxCount > 1) {
    return `${parcels} · ${t('lots.cartonsCount', { count: boxCount })}`
  }
  return parcels
}

function formatLotDate(iso: string, locale: string) {
  try {
    return new Date(iso).toLocaleString(
      appDateLocale(locale === 'ar' ? 'ar' : locale === 'en' ? 'en' : 'fr'),
      { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' },
    )
  } catch {
    return iso
  }
}

export function LotsPage() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const { token, user } = useAuth()
  const membershipRole = (user?.membershipRole ?? null) as MembershipRole | null
  const [searchParams, setSearchParams] = useSearchParams()
  const [items, setItems] = useState<ShipmentLotRow[]>([])
  const [kpiItems, setKpiItems] = useState<ShipmentLotRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<ShipmentLotStatus | ''>('')
  const [carrierFilter, setCarrierFilter] = useState<string>('')
  const [warehouseFilter, setWarehouseFilter] = useState<string>('')
  const [datePreset, setDatePreset] = useState<DatePreset>('all')
  const [q, setQ] = useState('')
  const [qDebounced, setQDebounced] = useState('')
  const [detail, setDetail] = useState<ShipmentLotRow | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [closePrompt, setClosePrompt] = useState<ShipmentLotRow | null>(null)
  const [closeBoxCount, setCloseBoxCount] = useState(1)
  const [cartonRemove, setCartonRemove] = useState<{
    lot: ShipmentLotRow
    orderId: string
    orderRef: string
  } | null>(null)
  const [cartonScan, setCartonScan] = useState('')
  const [cartonManualReason, setCartonManualReason] = useState('')
  const [reprintPrompt, setReprintPrompt] = useState<ShipmentLotRow | null>(null)
  const detailShown = useRetainedValue(detail)
  const closeShown = useRetainedValue(closePrompt)
  const cartonShown = useRetainedValue(cartonRemove)
  const reprintShown = useRetainedValue(reprintPrompt)
  const [allowManualAgents, setAllowManualAgents] = useState(false)
  const [carriers, setCarriers] = useState<CarrierAccount[]>([])
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const canAddOrdersManual = canManualLotAttach(membershipRole, allowManualAgents)

  useEffect(() => {
    const handle = window.setTimeout(() => setQDebounced(q.trim()), 250)
    return () => window.clearTimeout(handle)
  }, [q])

  useEffect(() => {
    if (!token) return
    void fetchShippingSettings(token)
      .then((s) => setAllowManualAgents(s.lotsAllowManualAttachForAgents === true))
      .catch(() => setAllowManualAgents(false))
    void fetchCarrierAccounts(token)
      .then((res) => setCarriers(res.items.filter((a) => a.active !== false)))
      .catch(() => setCarriers([]))
    void fetchWarehouses(token)
      .then((rows) => setWarehouses(operationalWarehouses(rows)))
      .catch(() => setWarehouses([]))
  }, [token])

  const loadKpis = useCallback(async () => {
    if (!token) return
    try {
      const res = await listShipmentLots(token)
      setKpiItems(res.items)
    } catch {
      /* KPI best-effort */
    }
  }, [token])

  const load = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const res = await listShipmentLots(token, {
        status: status || undefined,
        q: qDebounced || undefined,
        carrierAccountId:
          carrierFilter === ''
            ? undefined
            : carrierFilter === 'none'
              ? null
              : carrierFilter,
        warehouseId: warehouseFilter || undefined,
      })
      setItems(res.items)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('lotsUi.error'))
    } finally {
      setLoading(false)
    }
  }, [token, status, qDebounced, carrierFilter, warehouseFilter, t])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    void loadKpis()
  }, [loadKpis])

  useEffect(() => {
    const lotId = searchParams.get('lot')
    if (!lotId || !token) return
    void openDetail(lotId)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open once from QR
  }, [searchParams, token])

  const visibleItems = useMemo(
    () => items.filter((lot) => inDatePreset(lot.createdAt, datePreset)),
    [items, datePreset],
  )

  const kpis = useMemo(() => {
    const source = kpiItems.length ? kpiItems : items
    const todayStart = startOfLocalDay()
    let open = 0
    let closed = 0
    let handedToday = 0
    let parcels = 0
    for (const lot of source) {
      if (lot.status === 'OPEN') open += 1
      if (lot.status === 'CLOSED') closed += 1
      if (
        lot.status === 'HANDED_OVER' &&
        lot.handedOverAt &&
        new Date(lot.handedOverAt).getTime() >= todayStart
      ) {
        handedToday += 1
      }
      if (lot.status !== 'CANCELLED') parcels += lot.orderCount
    }
    return { open, closed, handedToday, parcels }
  }, [kpiItems, items])

  async function openDetail(id: string) {
    if (!token) return
    setBusyId(id)
    try {
      const full = await getShipmentLot(token, id)
      setDetail(full)
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('lot', id)
          return next
        },
        { replace: true },
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : t('lotsUi.error'))
    } finally {
      setBusyId(null)
    }
  }

  function closeDetail() {
    setDetail(null)
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('lot')
        return next
      },
      { replace: true },
    )
  }

  async function onPrint(lot: ShipmentLotRow) {
    if (!token) return
    setBusyId(lot.id)
    try {
      const data = await fetchLotPrintData(token, lot.id)
      printLotLabelHtml(buildLotLabelHtml(data))
      setReprintPrompt(null)
      await load()
      await loadKpis()
      if (detail?.id === lot.id) setDetail(await getShipmentLot(token, lot.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('lotsUi.printFailed'))
    } finally {
      setBusyId(null)
    }
  }

  async function onReprintAllBordereaux(lot: ShipmentLotRow) {
    if (!token) return
    setBusyId(lot.id)
    try {
      const full = lot.orders?.length ? lot : await getShipmentLot(token, lot.id)
      const ids = (full.orders ?? []).map((o) => o.id)
      if (!ids.length) {
        setError(t('lots.noOrders'))
        return
      }
      await printLabelsFromClick(token, ids)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('lotsUi.printFailed'))
    } finally {
      setBusyId(null)
    }
  }

  function askClose(lot: ShipmentLotRow) {
    setCloseBoxCount(Math.max(1, lot.boxCount || 1))
    setClosePrompt(lot)
  }

  async function confirmClose() {
    if (!token || !closePrompt) return
    const lot = closePrompt
    setBusyId(lot.id)
    setClosePrompt(null)
    try {
      const res = await closeShipmentLot(token, lot.id, {
        boxCount: Math.max(1, closeBoxCount),
      })
      if (res.autoPrint) {
        const data = await fetchLotPrintData(token, lot.id)
        printLotLabelHtml(buildLotLabelHtml(data))
      }
      await load()
      await loadKpis()
      if (detail?.id === lot.id) setDetail(await getShipmentLot(token, lot.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('lotsUi.closeFailed'))
    } finally {
      setBusyId(null)
    }
  }

  async function onCancel(lot: ShipmentLotRow) {
    if (!token) return
    if (!window.confirm(t('lots.cancelConfirm'))) return
    setBusyId(lot.id)
    try {
      await cancelShipmentLot(token, lot.id)
      await load()
      await loadKpis()
      if (detail?.id === lot.id) setDetail(await getShipmentLot(token, lot.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('lotsUi.cancelFailed'))
    } finally {
      setBusyId(null)
    }
  }

  async function onRemoveOrder(lotId: string, orderId: string) {
    if (!token) return
    setBusyId(lotId)
    try {
      const updated = await removeOrdersFromLot(token, lotId, { orderIds: [orderId] })
      setDetail(updated)
      await load()
      await loadKpis()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('lotsUi.removeFailed'))
    } finally {
      setBusyId(null)
    }
  }

  function askCartonRemove(lot: ShipmentLotRow, orderId: string, orderRef: string) {
    setCartonScan('')
    setCartonManualReason('')
    setCartonRemove({ lot, orderId, orderRef })
  }

  async function confirmCartonRemove() {
    if (!token || !cartonRemove) return
    const { lot, orderId } = cartonRemove
    setBusyId(lot.id)
    try {
      const updated = await cartonRemoveFromLot(token, lot.id, {
        orderId,
        scannedOrderId: cartonScan.trim() || null,
        manualConfirmReason: cartonManualReason.trim() || null,
      })
      setCartonRemove(null)
      setDetail(updated)
      await load()
      await loadKpis()
      setReprintPrompt(updated)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('lotsUi.removeFailed'))
    } finally {
      setBusyId(null)
    }
  }

  async function onAddOrders(lot: ShipmentLotRow) {
    if (!token || !canAddOrdersManual) return
    const raw = window.prompt(t('lots.addOrdersPrompt'))
    if (!raw?.trim()) return
    const orderIds = raw
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (!orderIds.length) return
    setBusyId(lot.id)
    try {
      const updated = await attachOrdersToLot(token, lot.id, {
        orderIds,
        manual: true,
      })
      setDetail(updated)
      await load()
      await loadKpis()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('lotsUi.addFailed'))
    } finally {
      setBusyId(null)
    }
  }

  const columns: DataColumn[] = [
    { id: 'ref', width: '140px', header: t('lots.col.ref'), sticky: true },
    { id: 'status', width: '110px', header: t('lots.col.status') },
    { id: 'carrier', width: '160px', header: t('lots.col.carrier') },
    {
      id: 'warehouse',
      width: '140px',
      header: t('lots.col.warehouse'),
      empty: isColumnEmpty(visibleItems, (lot) => lot.warehouseName),
    },
    { id: 'parcels', width: '120px', header: t('lots.col.parcels') },
    {
      id: 'cod',
      width: '120px',
      align: 'end',
      header: t('lots.col.cod'),
      empty: isColumnEmpty(visibleItems, (lot) => lot.totalCod),
    },
    {
      id: 'createdBy',
      width: '140px',
      header: t('lots.col.createdBy'),
      defaultHidden: true,
      empty: isColumnEmpty(visibleItems, (lot) => lot.createdByName),
    },
    { id: 'date', width: '120px', header: t('lots.col.date') },
    { id: 'actions', width: '200px', header: <span className="sr-only">{t('orders.actionsCol')}</span> },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 bg-surface-1 p-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-semibold tracking-[-0.02em] text-neutral-900 dark:text-neutral-50">
            {t('lots.title')}
          </h1>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            void load()
            void loadKpis()
          }}
          title={t('lots.subtitle')}
        >
          <RefreshCw />
          {t('lots.refresh')}
        </Button>
      </header>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <KpiCard label={t('lots.kpi.open')} value={String(kpis.open)} />
        <KpiCard label={t('lots.kpi.closed')} value={String(kpis.closed)} />
        <KpiCard label={t('lots.kpi.handedToday')} value={String(kpis.handedToday)} />
        <KpiCard label={t('lots.kpi.parcelsInLots')} value={String(kpis.parcels)} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('lots.searchPlaceholder')}
            className="h-10 w-full rounded-[10px] border border-neutral-200 bg-surface-2 pe-3 ps-8 text-[13px] dark:border-white/10"
          />
        </label>
        <FilterSelect
          value={status}
          onValueChange={(next) => setStatus(next as ShipmentLotStatus | '')}
          aria-label={t('lots.col.status')}
          className="h-9 max-w-[160px] rounded-lg border border-neutral-200 bg-surface-2 px-2 text-[13px] dark:border-neutral-700"
        >
          <FilterSelectItem value="">{t('lots.filterAll')}</FilterSelectItem>
          {LOT_STATUSES.map((s) => (
            <FilterSelectItem key={s} value={s}>
              {t(`lots.status.${s}` as MessageKey)}
            </FilterSelectItem>
          ))}
        </FilterSelect>
        <FilterSelect
          value={carrierFilter}
          onValueChange={(next) => setCarrierFilter(next)}
          aria-label={t('lots.col.carrier')}
          className="h-9 max-w-[180px] rounded-lg border border-neutral-200 bg-surface-2 px-2 text-[13px] dark:border-neutral-700"
        >
          <FilterSelectItem value="">{t('lots.filterCarrierAll')}</FilterSelectItem>
          <FilterSelectItem value="none">{t('lots.noCarrier')}</FilterSelectItem>
          {carriers.map((c) => (
            <FilterSelectItem key={c.id} value={c.id}>
              {c.name}
            </FilterSelectItem>
          ))}
        </FilterSelect>
        <FilterSelect
          value={warehouseFilter}
          onValueChange={(next) => setWarehouseFilter(next)}
          aria-label={t('lots.col.warehouse')}
          className="h-9 max-w-[180px] rounded-lg border border-neutral-200 bg-surface-2 px-2 text-[13px] dark:border-neutral-700"
        >
          <FilterSelectItem value="">{t('lots.filterWarehouseAll')}</FilterSelectItem>
          {warehouses.map((w) => (
            <FilterSelectItem key={w.id} value={w.id}>
              {w.name}
            </FilterSelectItem>
          ))}
        </FilterSelect>
        <FilterSelect
          value={datePreset}
          onValueChange={(next) => setDatePreset(next as DatePreset)}
          aria-label={t('lots.filterDate')}
          className="h-9 max-w-[140px] rounded-lg border border-neutral-200 bg-surface-2 px-2 text-[13px] dark:border-neutral-700"
        >
          <FilterSelectItem value="all">{t('lots.filterDate')}</FilterSelectItem>
          <FilterSelectItem value="today">{t('orders.dateToday')}</FilterSelectItem>
          <FilterSelectItem value="7d">{t('orders.date7')}</FilterSelectItem>
          <FilterSelectItem value="30d">{t('orders.date30')}</FilterSelectItem>
        </FilterSelect>
      </div>

      {error ? (
        <p
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
        <DataTable
          bare
          columns={columns}
          columnsKey="manifests"
          label={t('lots.title')}
          loading={loading}
          isEmpty={!loading && visibleItems.length === 0}
          empty={
            <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-3 py-4 text-center">
              <Package className="size-8 opacity-40" />
              <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-white">
                {t('lots.emptyTitle')}
              </h2>
              <ol className="space-y-1.5 text-start text-[13px] text-neutral-600 dark:text-neutral-300">
                <li>{t('lots.emptyStep1')}</li>
                <li>{t('lots.emptyStep2')}</li>
                <li>{t('lots.emptyStep3')}</li>
              </ol>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <Button asChild>
                  <Link to="/app/settings/livraison">{t('lots.emptyCtaSettings')}</Link>
                </Button>
                <Button asChild variant="secondary">
                  <Link to="/app/orders?status=packing">{t('lots.emptyCtaPacking')}</Link>
                </Button>
              </div>
            </div>
          }
        >
          {visibleItems.map((lot) => {
            const carrierName = (lot.carrierName ?? '').trim()
            const carrierLabel = carrierName || t('lots.noCarrier')
            const logoKey = lot.carrierKey || 'internal'
            return (
              <DataTableRow key={lot.id} onOpen={() => void openDetail(lot.id)}>
                <DataTableCell sticky stickyLeft={0}>
                  <span
                    className="block min-w-0 truncate font-mono text-[13px] font-semibold text-neutral-900 dark:text-white"
                    title={lot.ref}
                  >
                    {lot.ref}
                  </span>
                </DataTableCell>
                <DataTableCell>
                  <span
                    className={cn(
                      'inline-flex max-w-full truncate rounded-full px-2 py-0.5 text-[11px] font-semibold',
                      lot.status === 'OPEN' &&
                        'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
                      lot.status === 'CLOSED' &&
                        'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200',
                      lot.status === 'HANDED_OVER' &&
                        'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
                      lot.status === 'DONE' &&
                        'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
                      lot.status === 'CANCELLED' &&
                        'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-200',
                    )}
                    title={t(`lots.status.${lot.status}` as MessageKey)}
                  >
                    {t(`lots.status.${lot.status}` as MessageKey)}
                  </span>
                  {(lot.flaggedCount ?? 0) > 0 ? (
                    <span className="ms-1 inline-flex rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-800">
                      {t('lots.badge.removal', { n: lot.flaggedCount! })}
                    </span>
                  ) : null}
                </DataTableCell>
                <DataTableCell>
                  <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                    {carrierName && lot.carrierKey ? (
                      <span
                        className={cn(
                          'inline-flex size-5 shrink-0 items-center justify-center overflow-hidden rounded',
                          appLogoBg(logoKey),
                        )}
                      >
                        <img src={appLogoSrc(logoKey)} alt="" className="size-3.5 object-contain" />
                      </span>
                    ) : (
                      <Truck className="size-3.5 shrink-0 text-neutral-400" />
                    )}
                    <span className="min-w-0 truncate" title={carrierLabel}>
                      {carrierLabel}
                    </span>
                  </span>
                </DataTableCell>
                <DataTableCell>
                  <span className="block min-w-0 truncate" title={lot.warehouseName || '—'}>
                    {lot.warehouseName || '—'}
                  </span>
                </DataTableCell>
                <DataTableCell>
                  <span
                    className="block min-w-0 truncate tabular-nums"
                    title={parcelsCell(lot.orderCount, lot.capacity, lot.boxCount, t)}
                  >
                    {parcelsCell(lot.orderCount, lot.capacity, lot.boxCount, t)}
                  </span>
                </DataTableCell>
                <DataTableCell align="end">
                  <span className="tabular-nums">
                    {lot.totalCod == null ? '—' : formatLotCod(lot.totalCod, locale)}
                  </span>
                </DataTableCell>
                <DataTableCell>
                  <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                    <Avatar name={lot.createdByName || '?'} size="sm" />
                    <span className="min-w-0 truncate" title={lot.createdByName || '—'}>
                      {lot.createdByName || '—'}
                    </span>
                  </span>
                </DataTableCell>
                <DataTableCell>
                  <CellDate
                    label={formatLotDate(lot.createdAt, locale)}
                    title={lot.createdAt}
                  />
                </DataTableCell>
                <DataTableCell>
                  <div
                    className="flex flex-wrap items-center justify-end gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={busyId === lot.id}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-neutral-200 px-2 text-[12px] hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                      title={t('lots.reprintAllLabels')}
                      onClick={() => void onReprintAllBordereaux(lot)}
                    >
                      <Printer className="size-3.5" />
                      <span className="hidden sm:inline">{t('lots.printBordereaux')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === lot.id}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-neutral-200 px-2 text-[12px] hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                      title={t('lots.printLotLabel')}
                      onClick={() => void onPrint(lot)}
                    >
                      <Package className="size-3.5" />
                      <span className="hidden lg:inline">{t('lots.printLotLabel')}</span>
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        className="inline-flex size-7 items-center justify-center rounded-md border border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                        aria-label={t('orders.actionsCol')}
                      >
                        <MoreHorizontal className="size-3.5" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => void openDetail(lot.id)}>
                          {t('lots.openLot')}
                        </DropdownMenuItem>
                        {(lot.status === 'OPEN' || lot.status === 'CLOSED') &&
                        lot.orderCount > 0 ? (
                          <DropdownMenuItem
                            onSelect={() =>
                              navigate(
                                `/app/orders?status=ready&scanAction=pickup&lotId=${encodeURIComponent(lot.id)}`,
                              )
                            }
                          >
                            <ScanLine className="me-2 size-3.5" />
                            {t('lots.scanPickup')}
                          </DropdownMenuItem>
                        ) : null}
                        {lot.status === 'OPEN' ? (
                          <DropdownMenuItem onSelect={() => askClose(lot)}>
                            {t('lots.close')}
                          </DropdownMenuItem>
                        ) : null}
                        {lot.status === 'OPEN' || lot.status === 'CLOSED' ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-red-600 focus:text-red-600"
                              onSelect={() => void onCancel(lot)}
                            >
                              {t('lots.cancel')}
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </DataTableCell>
              </DataTableRow>
            )
          })}
        </DataTable>
      </div>

      {detailShown ? (
        <LotDrawer
          open={detail != null}
          lot={detailShown}
          busy={busyId === detailShown.id}
          canAddOrdersManual={canAddOrdersManual}
          onClose={closeDetail}
          onPrintBordereaux={() => void onReprintAllBordereaux(detailShown)}
          onPrintLotLabel={() => void onPrint(detailShown)}
          onAddOrders={() => void onAddOrders(detailShown)}
          onCancelLot={() => void onCancel(detailShown)}
          onAskClose={() => askClose(detailShown)}
          onRemoveOrder={(orderId) => void onRemoveOrder(detailShown.id, orderId)}
          onAskCartonRemove={(orderId, orderRef) => askCartonRemove(detailShown, orderId, orderRef)}
        />
      ) : null}

      <Dialog open={closePrompt != null} onOpenChange={(open) => !open && setClosePrompt(null)}>
        <DialogContent className="max-w-sm">
          {closeShown ? (
            <>
              <div className="p-4">
                <DialogTitle className="text-[15px]">{t('lots.closeDialogTitle')}</DialogTitle>
                <DialogDescription className="mt-1 text-[13px]">
                  {closeShown.ref} ·{' '}
                  {parcelsCell(closeShown.orderCount, closeShown.capacity, closeShown.boxCount, t)}
                </DialogDescription>
                <label className="mt-3 block text-[12px] font-medium text-neutral-600 dark:text-neutral-400">
                  {t('lots.boxCountLabel')}
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    value={closeBoxCount}
                    onChange={(e) => setCloseBoxCount(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1"
                  />
                </label>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setClosePrompt(null)}>
                  {t('common.cancel')}
                </Button>
                <Button onClick={() => void confirmClose()}>{t('lots.closeAndPrint')}</Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={cartonRemove != null} onOpenChange={(open) => !open && setCartonRemove(null)}>
        <DialogContent className="max-w-sm">
          {cartonShown ? (
            <>
              <div className="p-4">
                <DialogTitle className="text-[15px]">
                  {t('lots.removeFromCartonTitle', { ref: cartonShown.orderRef })}
                </DialogTitle>
                <DialogDescription className="mt-1 text-[13px]">{t('lots.removeFromCartonHelp')}</DialogDescription>
                <label className="mt-3 block text-[12px] font-medium text-neutral-600 dark:text-neutral-400">
                  {t('lots.scanParcel')}
                  <Input
                    value={cartonScan}
                    onChange={(e) => setCartonScan(e.target.value)}
                    placeholder={cartonShown.orderRef}
                    className="mt-1"
                    autoFocus
                  />
                </label>
                <label className="mt-3 block text-[12px] font-medium text-neutral-600 dark:text-neutral-400">
                  {t('lots.manualReason')}
                  <Input
                    value={cartonManualReason}
                    onChange={(e) => setCartonManualReason(e.target.value)}
                    placeholder={t('lots.manualReasonPlaceholder')}
                    className="mt-1"
                  />
                </label>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setCartonRemove(null)}>
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="destructive"
                  disabled={!cartonScan.trim() && !cartonManualReason.trim()}
                  onClick={() => void confirmCartonRemove()}
                >
                  {t('lots.confirmRemove')}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={reprintPrompt != null} onOpenChange={(open) => !open && setReprintPrompt(null)}>
        <DialogContent className="max-w-sm">
          {reprintShown ? (
            <>
              <div className="p-4">
                <DialogTitle className="text-[15px]">{t('lots.reprintNeededTitle')}</DialogTitle>
                <DialogDescription className="mt-1 text-[13px]">{t('lots.reprintNeeded')}</DialogDescription>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setReprintPrompt(null)}>
                  {t('lots.later')}
                </Button>
                <Button onClick={() => void onPrint(reprintShown)}>{t('lots.reprintNow')}</Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-surface-border bg-surface-2 shadow-card px-3 py-2.5">
      <div className="truncate text-[11px] font-medium uppercase tracking-wide text-neutral-500">
        {label}
      </div>
      <div className="mt-0.5 truncate text-[18px] font-semibold tabular-nums tracking-tight text-neutral-900 dark:text-white">
        {value}
      </div>
    </div>
  )
}
