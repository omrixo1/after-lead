import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Package, Printer, RefreshCw, ScanLine, X } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
import { useI18n } from '@/lib/i18n'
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
import { fetchShippingSettings, printLabelsFromClick } from '@/lib/shipping-api'
import { canManualLotAttach } from '@/pages/orders/assign-to-lot'
import { buildLotLabelHtml, printLotLabelHtml } from '@/print/build-lot-label-html'
import { cn } from '@/lib/utils'

const STATUSES: Array<ShipmentLotStatus | ''> = [
  '',
  'OPEN',
  'CLOSED',
  'HANDED_OVER',
  'DONE',
  'CANCELLED',
]

function money(n: number | null | undefined, currency = 'TND') {
  if (n == null) return '—'
  return `${n.toFixed(3)} ${currency}`
}

function parcelsLabel(
  orderCount: number,
  capacity: number | null | undefined,
  t: (k: never, vars?: Record<string, string | number>) => string,
) {
  if (capacity == null || capacity <= 0) {
    return t('lots.parcelsCount' as never, { count: orderCount })
  }
  return t('lots.parcelsCountOf' as never, { count: orderCount, capacity })
}

function timelineLabel(action: string, t: (k: never) => string) {
  const key = `lots.timeline.${action.replace(/\./g, '_')}` as never
  const translated = t(key)
  return translated === key ? action : translated
}

export function LotsPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const membershipRole = (user?.membershipRole ?? null) as MembershipRole | null
  const [searchParams] = useSearchParams()
  const [items, setItems] = useState<ShipmentLotRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<ShipmentLotStatus | ''>('')
  const [q, setQ] = useState('')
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
  const canAddOrdersManual = canManualLotAttach(membershipRole, allowManualAgents)

  useEffect(() => {
    if (!token) return
    void fetchShippingSettings(token)
      .then((s) => setAllowManualAgents(s.lotsAllowManualAttachForAgents === true))
      .catch(() => setAllowManualAgents(false))
  }, [token])

  const load = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const res = await listShipmentLots(token, {
        status: status || undefined,
        q: q.trim() || undefined,
      })
      setItems(res.items)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }, [token, status, q])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const lotId = searchParams.get('lot')
    if (!lotId || !token) return
    void openDetail(lotId)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open once from QR
  }, [searchParams, token])

  async function openDetail(id: string) {
    if (!token) return
    setBusyId(id)
    try {
      setDetail(await getShipmentLot(token, id))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setBusyId(null)
    }
  }

  async function onPrint(lot: ShipmentLotRow) {
    if (!token) return
    setBusyId(lot.id)
    try {
      const data = await fetchLotPrintData(token, lot.id)
      printLotLabelHtml(buildLotLabelHtml(data))
      setReprintPrompt(null)
      await load()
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
      const full = lot.orders?.length
        ? lot
        : await getShipmentLot(token, lot.id)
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
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ajout impossible')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-neutral-900 dark:text-white">
            {t('lots.title')}
          </h1>
          <p className="mt-1 text-[13px] text-neutral-500">{t('lots.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-neutral-700"
        >
          <RefreshCw className="size-3.5" />
          Actualiser
        </button>
      </header>

      <div className="flex flex-wrap gap-2">
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as ShipmentLotStatus | '')}
          className="h-9 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-neutral-700 dark:bg-neutral-900"
        >
          {STATUSES.map((s) => (
            <option key={s || 'all'} value={s}>
              {s ? t(`lots.status.${s}` as never) : t('lots.filterAll')}
            </option>
          ))}
        </select>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('lots.searchPlaceholder')}
          className="h-9 min-w-[200px] rounded-lg border border-neutral-200 bg-white px-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-900"
        />
      </div>

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
        <table className="w-full min-w-[880px] text-left text-[13px]">
          <thead className="sticky top-0 bg-neutral-50 text-[11px] uppercase tracking-wide text-neutral-500 dark:bg-neutral-900">
            <tr>
              <th className="px-3 py-2 font-medium">{t('lots.col.ref')}</th>
              <th className="px-3 py-2 font-medium">{t('lots.col.carrier')}</th>
              <th className="px-3 py-2 font-medium">{t('lots.col.warehouse')}</th>
              <th className="px-3 py-2 font-medium">{t('lots.col.parcels')}</th>
              <th className="px-3 py-2 font-medium">{t('lots.col.cod')}</th>
              <th className="px-3 py-2 font-medium">{t('lots.col.status')}</th>
              <th className="px-3 py-2 font-medium">{t('lots.col.createdBy')}</th>
              <th className="px-3 py-2 font-medium">{t('lots.col.date')}</th>
              <th className="px-3 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} className="px-3 py-8 text-center text-neutral-500">
                  …
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-12">
                  <div className="mx-auto flex max-w-md flex-col items-center gap-3 text-center">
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
                </td>
              </tr>
            ) : (
              items.map((lot) => (
                <tr
                  key={lot.id}
                  className="cursor-pointer border-t border-neutral-100 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900/60"
                  onClick={() => void openDetail(lot.id)}
                >
                  <td className="px-3 py-2.5 font-medium">{lot.ref}</td>
                  <td className="px-3 py-2.5">{lot.carrierName || '—'}</td>
                  <td className="px-3 py-2.5">{lot.warehouseName || '—'}</td>
                  <td className="px-3 py-2.5 tabular-nums">
                    {parcelsLabel(lot.orderCount, lot.capacity, t)}
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">{money(lot.totalCod)}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        className={cn(
                          'inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-medium',
                          lot.status === 'OPEN' && 'bg-emerald-100 text-emerald-800',
                          lot.status === 'CLOSED' && 'bg-sky-100 text-sky-800',
                          lot.status === 'HANDED_OVER' && 'bg-amber-100 text-amber-900',
                          lot.status === 'DONE' && 'bg-neutral-200 text-neutral-700',
                          lot.status === 'CANCELLED' && 'bg-red-100 text-red-800',
                        )}
                      >
                        {t(`lots.status.${lot.status}` as never)}
                      </span>
                      {(lot.flaggedCount ?? 0) > 0 ? (
                        <span className="inline-flex rounded-md bg-red-100 px-1.5 py-0.5 text-[11px] font-medium text-red-800">
                          {t('lots.badge.removal', { n: lot.flaggedCount! })}
                        </span>
                      ) : null}
                      {lot.labelNeedsReprintAt ? (
                        <span className="inline-flex rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                          {t('lots.badge.reprint')}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">{lot.createdByName || '—'}</td>
                  <td className="px-3 py-2.5 text-neutral-500">
                    {new Date(lot.createdAt).toLocaleString()}
                  </td>
                  <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                    <div className="flex flex-wrap justify-end gap-1">
                      <button
                        type="button"
                        disabled={busyId === lot.id}
                        className="rounded-md border border-neutral-200 px-2 py-1 text-[12px] hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
                        title={t('lots.reprintAllLabels')}
                        onClick={() => void onReprintAllBordereaux(lot)}
                      >
                        {t('lots.reprintAllShort')}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === lot.id}
                        className="inline-flex items-center gap-1 rounded-md border border-neutral-200 px-2 py-1 text-[12px] hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
                        title={t('lots.reprintLabel')}
                        onClick={() => void onPrint(lot)}
                      >
                        <Printer className="size-3.5" />
                        Étiquette
                      </button>
                      {(lot.status === 'OPEN' || lot.status === 'CLOSED') && lot.orderCount > 0 ? (
                        <Link
                          to={`/app/orders?status=ready&scanAction=pickup&lotId=${encodeURIComponent(lot.id)}`}
                          className="inline-flex items-center gap-1 rounded-md bg-neutral-900 px-2 py-1 text-[12px] font-medium text-white dark:bg-white dark:text-neutral-900"
                          title={t('lots.scanPickup')}
                        >
                          <ScanLine className="size-3.5" />
                          {t('lots.scanPickup')}
                        </Link>
                      ) : null}
                      {lot.status === 'OPEN' ? (
                        <button
                          type="button"
                          disabled={busyId === lot.id}
                          className="rounded-md px-2 py-1 text-[12px] hover:bg-neutral-100 dark:hover:bg-neutral-800"
                          onClick={() => askClose(lot)}
                        >
                          {t('lots.close')}
                        </button>
                      ) : null}
                      {lot.status === 'OPEN' || lot.status === 'CLOSED' ? (
                        <button
                          type="button"
                          disabled={busyId === lot.id}
                          className="rounded-md px-2 py-1 text-[12px] text-red-600 hover:bg-red-50"
                          onClick={() => void onCancel(lot)}
                        >
                          {t('lots.cancel')}
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {detail ? (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={() => setDetail(null)}>
          <aside
            className="flex h-full w-full max-w-md flex-col bg-white shadow-xl dark:bg-neutral-950"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
              <div>
                <div className="text-[15px] font-semibold">{detail.ref}</div>
                <div className="text-[12px] text-neutral-500">
                  {t(`lots.status.${detail.status}` as never)}
                  {detail.boxCount > 1 ? ` · ${t('lots.cartons')} ${detail.boxCount}` : ''}
                </div>
              </div>
              <button type="button" className="size-8 rounded-md hover:bg-neutral-100" onClick={() => setDetail(null)}>
                <X className="mx-auto size-4" />
              </button>
            </div>
            <div className="space-y-4 overflow-auto p-4 text-[13px]">
              {(detail.flaggedCount ?? 0) > 0 ? (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-800" role="alert">
                  {t('lots.flaggedAlert', { n: detail.flaggedCount! })}
                </p>
              ) : null}
              {detail.labelNeedsReprintAt ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                  {t('lots.reprintNeeded')}{' '}
                  <button
                    type="button"
                    className="font-medium underline"
                    onClick={() => void onPrint(detail)}
                  >
                    {t('lots.reprintNow')}
                  </button>
                </p>
              ) : null}
              <p>
                {detail.carrierName} · {detail.warehouseName || '—'}
              </p>
              <p className="tabular-nums">
                {parcelsLabel(detail.orderCount, detail.capacity, t)} · {money(detail.totalCod)}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId === detail.id}
                  className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[12px] dark:border-neutral-700"
                  onClick={() => void onReprintAllBordereaux(detail)}
                >
                  {t('lots.reprintAllLabels')}
                </button>
                <button
                  type="button"
                  disabled={busyId === detail.id}
                  className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[12px] dark:border-neutral-700"
                  onClick={() => void onPrint(detail)}
                >
                  {t('lots.reprintLabel')}
                </button>
                {(detail.status === 'OPEN' || detail.status === 'CLOSED') &&
                detail.orderCount > 0 ? (
                  <Link
                    to={`/app/orders?status=ready&scanAction=pickup&lotId=${encodeURIComponent(detail.id)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-2.5 py-1.5 text-[12px] font-medium text-white dark:bg-white dark:text-neutral-900"
                  >
                    <ScanLine className="size-3.5" />
                    {t('lots.scanPickup')}
                  </Link>
                ) : null}
                {detail.status === 'OPEN' ? (
                  <>
                    {canAddOrdersManual ? (
                      <button
                        type="button"
                        disabled={busyId === detail.id}
                        className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[12px] dark:border-neutral-700"
                        onClick={() => void onAddOrders(detail)}
                      >
                        {t('lots.addOrders')}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={busyId === detail.id}
                      className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[12px] dark:border-neutral-700"
                      onClick={() => askClose(detail)}
                    >
                      {t('lots.close')}
                    </button>
                  </>
                ) : null}
              </div>
              <div>
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                  {t('lots.orders')}
                </h3>
                <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                  {(detail.orders ?? []).map((o) => {
                    const flagged = Boolean(o.lotRemovalRequiredAt)
                    const ref = o.ref || o.id.slice(0, 8)
                    return (
                      <li key={o.id} className="flex items-center justify-between gap-2 px-3 py-2">
                        <div className="min-w-0">
                          <Link
                            to={`/app/orders?order=${encodeURIComponent(o.id)}`}
                            className="font-medium text-primary hover:underline"
                          >
                            {ref}
                          </Link>
                          <div className="text-[12px] text-neutral-500">
                            {o.customerName} · {o.shippingGov || '—'} · {o.status}
                            {o.lotBoxIndex != null && detail.boxCount > 1
                              ? ` · ${t('lots.carton')} ${o.lotBoxIndex}/${detail.boxCount}`
                              : ''}
                          </div>
                          {flagged ? (
                            <div className="mt-1 text-[12px] font-medium text-red-700">
                              {t('lots.removeFromCartonTitle', { ref })}
                            </div>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <div className="text-right tabular-nums text-[12px]">
                            {money(o.total, o.currency)}
                          </div>
                          {flagged ? (
                            <button
                              type="button"
                              className="text-[11px] font-medium text-red-700 hover:underline"
                              onClick={() => askCartonRemove(detail, o.id, ref)}
                            >
                              {t('lots.removeFromCarton')}
                            </button>
                          ) : detail.status === 'OPEN' ? (
                            <button
                              type="button"
                              className="text-[11px] text-red-600 hover:underline"
                              onClick={() => void onRemoveOrder(detail.id, o.id)}
                            >
                              {t('lots.removeOrder')}
                            </button>
                          ) : null}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
              {(detail.timeline?.length ?? 0) > 0 ? (
                <div>
                  <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                    {t('lots.timelineTitle')}
                  </h3>
                  <ol className="space-y-2 border-s border-neutral-200 ps-3 dark:border-neutral-800">
                    {detail.timeline!.map((ev, i) => {
                      const sansScan =
                        ev.metadata &&
                        (ev.metadata.sansScan === true || ev.metadata.manual === true)
                      return (
                      <li key={`${ev.action}-${ev.at}-${i}`} className="relative text-[12px]">
                        <span className="absolute -start-[17px] top-1.5 size-2 rounded-full bg-neutral-400" />
                        <div className="font-medium">
                          {timelineLabel(ev.action, t as never)}
                          {sansScan ? (
                            <span className="ms-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                              {t('lots.timeline.sansScan')}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-neutral-500">{new Date(ev.at).toLocaleString()}</div>
                      </li>
                      )
                    })}
                  </ol>
                </div>
              ) : null}
            </div>
          </aside>
        </div>
      ) : null}

      {closePrompt ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-4 shadow-xl dark:bg-neutral-950">
            <h2 className="text-[15px] font-semibold">{t('lots.closeDialogTitle')}</h2>
            <p className="mt-1 text-[13px] text-neutral-500">
              {closePrompt.ref} · {parcelsLabel(closePrompt.orderCount, closePrompt.capacity, t)}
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
                {t('lots.cancel')}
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
                {t('lots.cancel')}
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
