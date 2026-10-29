import { useCallback, useEffect, useMemo, useState } from 'react'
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
  type DataColumn,
} from '@/components/data-table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { fetchWarehouses, type WarehouseRow } from '@/lib/inventory-api'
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
      locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN',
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
      .then((rows) => setWarehouses(rows))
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
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }, [token, status, qDebounced, carrierFilter, warehouseFilter])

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
      setError(e instanceof Error ? e.message : 'Erreur')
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
      setError(e instanceof Error ? e.message : 'Impression impossible')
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
      setError(e instanceof Error ? e.message : 'Impression impossible')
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
      setError(e instanceof Error ? e.message : 'Fermeture impossible')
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
      setError(e instanceof Error ? e.message : 'Annulation impossible')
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
      setError(e instanceof Error ? e.message : 'Retrait impossible')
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
      setError(e instanceof Error ? e.message : 'Retrait impossible')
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
      setError(e instanceof Error ? e.message : 'Ajout impossible')
    } finally {
      setBusyId(null)
    }
  }

  const columns: DataColumn[] = [
    { id: 'ref', width: '140px', header: t('lots.col.ref'), sticky: true },
    { id: 'status', width: '110px', header: t('lots.col.status') },
    { id: 'carrier', width: '160px', header: t('lots.col.carrier') },
    { id: 'warehouse', width: '140px', header: t('lots.col.warehouse') },
    { id: 'parcels', width: '120px', header: t('lots.col.parcels') },
    { id: 'cod', width: '120px', align: 'end', header: t('lots.col.cod') },
    { id: 'createdBy', width: '140px', header: t('lots.col.createdBy') },
    { id: 'date', width: '120px', header: t('lots.col.date') },
    { id: 'actions', width: '200px', header: <span className="sr-only">{t('orders.actionsCol')}</span> },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 bg-neutral-100 p-5 dark:bg-neutral-950">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-semibold tracking-[-0.02em] text-neutral-900 dark:text-neutral-50">
            {t('lots.title')}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            void load()
            void loadKpis()
          }}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-[10px] border border-neutral-200 bg-white px-3 text-[13px] dark:border-white/10 dark:bg-neutral-900"
          title={t('lots.subtitle')}
        >
          <RefreshCw className="size-3.5" />
          {t('lots.refresh')}
        </button>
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
            className="h-10 w-full rounded-[10px] border border-neutral-200 bg-white pe-3 ps-8 text-[13px] dark:border-white/10 dark:bg-neutral-900"
          />
        </label>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as ShipmentLotStatus | '')}
          aria-label={t('lots.col.status')}
          className="h-9 max-w-[160px] rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-neutral-700 dark:bg-neutral-900"
        >
          <option value="">{t('lots.filterAll')}</option>
          {LOT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`lots.status.${s}` as MessageKey)}
            </option>
          ))}
        </select>
        <select
          value={carrierFilter}
          onChange={(e) => setCarrierFilter(e.target.value)}
          aria-label={t('lots.col.carrier')}
          className="h-9 max-w-[180px] rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-neutral-700 dark:bg-neutral-900"
        >
          <option value="">{t('lots.filterCarrierAll')}</option>
          <option value="none">{t('lots.noCarrier')}</option>
          {carriers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={warehouseFilter}
          onChange={(e) => setWarehouseFilter(e.target.value)}
          aria-label={t('lots.col.warehouse')}
          className="h-9 max-w-[180px] rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-neutral-700 dark:bg-neutral-900"
        >
          <option value="">{t('lots.filterWarehouseAll')}</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        <select
          value={datePreset}
          onChange={(e) => setDatePreset(e.target.value as DatePreset)}
          aria-label={t('lots.filterDate')}
          className="h-9 max-w-[140px] rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-neutral-700 dark:bg-neutral-900"
        >
          <option value="all">{t('lots.filterDate')}</option>
          <option value="today">{t('orders.dateToday')}</option>
          <option value="7d">{t('orders.date7')}</option>
          <option value="30d">{t('orders.date30')}</option>
        </select>
      </div>

      {error ? (
        <p
          className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-white/[0.08] dark:bg-neutral-900 dark:shadow-none">
        <DataTable
          bare
          columns={columns}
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
                <Link
                  to="/app/settings/livraison"
                  className="inline-flex h-9 items-center rounded-lg bg-neutral-900 px-3 text-[13px] font-medium text-white dark:bg-white dark:text-neutral-900"
                >
                  {t('lots.emptyCtaSettings')}
                </Link>
                <Link
                  to="/app/orders?status=packing"
                  className="inline-flex h-9 items-center rounded-lg border border-neutral-200 px-3 text-[13px] font-medium dark:border-neutral-700"
                >
                  {t('lots.emptyCtaPacking')}
                </Link>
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

      {detail ? (
        <LotDrawer
          lot={detail}
          busy={busyId === detail.id}
          canAddOrdersManual={canAddOrdersManual}
          onClose={closeDetail}
          onPrintBordereaux={() => void onReprintAllBordereaux(detail)}
          onPrintLotLabel={() => void onPrint(detail)}
          onAddOrders={() => void onAddOrders(detail)}
          onCancelLot={() => void onCancel(detail)}
          onAskClose={() => askClose(detail)}
          onRemoveOrder={(orderId) => void onRemoveOrder(detail.id, orderId)}
          onAskCartonRemove={(orderId, orderRef) => askCartonRemove(detail, orderId, orderRef)}
        />
      ) : null}

      {closePrompt ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-4 shadow-xl dark:bg-neutral-950">
            <h2 className="text-[15px] font-semibold">{t('lots.closeDialogTitle')}</h2>
            <p className="mt-1 text-[13px] text-neutral-500">
              {closePrompt.ref} ·{' '}
              {parcelsCell(closePrompt.orderCount, closePrompt.capacity, closePrompt.boxCount, t)}
            </p>
            <label className="mt-3 block text-[12px] font-medium text-neutral-600">
              {t('lots.boxCountLabel')}
              <input
                type="number"
                min={1}
                max={50}
                value={closeBoxCount}
                onChange={(e) => setCloseBoxCount(Math.max(1, Number(e.target.value) || 1))}
                className="mt-1 h-9 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-900"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-lg px-3 py-1.5 text-[13px] hover:bg-neutral-100 dark:hover:bg-neutral-800"
                onClick={() => setClosePrompt(null)}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="rounded-lg bg-neutral-900 px-3 py-1.5 text-[13px] text-white dark:bg-white dark:text-neutral-900"
                onClick={() => void confirmClose()}
              >
                {t('lots.closeAndPrint')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {cartonRemove ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-4 shadow-xl dark:bg-neutral-950">
            <h2 className="text-[15px] font-semibold">
              {t('lots.removeFromCartonTitle', { ref: cartonRemove.orderRef })}
            </h2>
            <p className="mt-1 text-[13px] text-neutral-500">{t('lots.removeFromCartonHelp')}</p>
            <label className="mt-3 block text-[12px] font-medium text-neutral-600">
              {t('lots.scanParcel')}
              <input
                value={cartonScan}
                onChange={(e) => setCartonScan(e.target.value)}
                placeholder={cartonRemove.orderRef}
                className="mt-1 h-9 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-900"
                autoFocus
              />
            </label>
            <label className="mt-3 block text-[12px] font-medium text-neutral-600">
              {t('lots.manualReason')}
              <input
                value={cartonManualReason}
                onChange={(e) => setCartonManualReason(e.target.value)}
                placeholder={t('lots.manualReasonPlaceholder')}
                className="mt-1 h-9 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-900"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-lg px-3 py-1.5 text-[13px] hover:bg-neutral-100 dark:hover:bg-neutral-800"
                onClick={() => setCartonRemove(null)}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                disabled={!cartonScan.trim() && !cartonManualReason.trim()}
                className="rounded-lg bg-red-700 px-3 py-1.5 text-[13px] text-white disabled:opacity-40"
                onClick={() => void confirmCartonRemove()}
              >
                {t('lots.confirmRemove')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {reprintPrompt ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-4 shadow-xl dark:bg-neutral-950">
            <h2 className="text-[15px] font-semibold">{t('lots.reprintNeededTitle')}</h2>
            <p className="mt-1 text-[13px] text-neutral-500">{t('lots.reprintNeeded')}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-lg px-3 py-1.5 text-[13px] hover:bg-neutral-100 dark:hover:bg-neutral-800"
                onClick={() => setReprintPrompt(null)}
              >
                {t('lots.later')}
              </button>
              <button
                type="button"
                className="rounded-lg bg-neutral-900 px-3 py-1.5 text-[13px] text-white dark:bg-white dark:text-neutral-900"
                onClick={() => void onPrint(reprintPrompt)}
              >
                {t('lots.reprintNow')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-neutral-200 bg-white px-3 py-2.5 dark:border-neutral-800 dark:bg-neutral-950">
      <div className="truncate text-[11px] font-medium uppercase tracking-wide text-neutral-500">
        {label}
      </div>
      <div className="mt-0.5 truncate text-[18px] font-semibold tabular-nums tracking-tight text-neutral-900 dark:text-white">
        {value}
      </div>
    </div>
  )
}
