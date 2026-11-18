import { useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Printer, ScanBarcode, Tag, X } from 'lucide-react'
import {
  Button,
  Checkbox,
  EmptyState,
  FilterSelect,
  FilterSelectItem,
  Input,
  toast,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { TablePageSkeleton } from '@/components/skeletons/page-skeletons'
import { ApiError } from '@/lib/api'
import { apiMessageText } from '@/lib/api-text'
import { useI18n } from '@/lib/i18n'
import { useOrdersSse } from '@/lib/orders-queries'
import { queryKeys } from '@/lib/query-keys'
import { scanBeep } from '@/lib/scan-sounds'
import { printLabelsFromClick } from '@/lib/shipping-api'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { cn } from '@/lib/utils'
import {
  etiquetageBatchPrint,
  etiquetageScan,
  fetchEtiquetageQueue,
  type EtiquetageQueue,
} from '@/lib/wms-handout-api'

const FILTER_CLASS = 'h-9 min-w-[11rem] rounded-lg border border-surface-border bg-surface-2 px-2 text-sm'

type ScanFlash =
  | { tone: 'ok'; text: string }
  | { tone: 'err'; text: string }
  | null

/** Team 2 — Étiquetage: reserved orders by carrier, batch print, label scan. */
export function WmsEtiquetagePanel() {
  const { token } = useAuth()
  const { t, locale } = useI18n()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { warehouseId, loading: whLoading } = useWmsWarehouse()
  const [carrierId, setCarrierId] = useState<string>('')
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [scan, setScan] = useState('')
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState<ScanFlash>(null)
  const scanRef = useRef<HTMLInputElement>(null)

  // Query keys live under `wmsTeam` / handouts — never soft-refresh all /orders/:id.
  useOrdersSse(token, scope, { softKeys: ['wmsTeam'], pollMs: 120_000 })

  useEffect(() => {
    scanRef.current?.focus()
  }, [])

  function refocusScan() {
    window.requestAnimationFrame(() => scanRef.current?.focus())
  }

  const queueKey = scope
    ? queryKeys.orders.wmsHandouts(scope, 'etiquetage', { warehouseId })
    : (['orders', 'etiquetage', 'off'] as const)

  const q = useQuery({
    queryKey: queueKey,
    queryFn: () => fetchEtiquetageQueue(token!, { warehouseId, carrierAccountId: null }),
    enabled: Boolean(token && scope && !whLoading),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })

  const carriers = q.data?.carriers ?? []
  const items = useMemo(() => {
    const all = q.data?.items ?? []
    if (!carrierId) return all
    if (carrierId === '__none__') return all.filter((i) => !i.carrier)
    return all.filter((i) => i.carrier?.id === carrierId)
  }, [q.data?.items, carrierId])
  const allSelected = items.length > 0 && items.every((i) => selected.has(i.orderId))

  const toggleAll = () => {
    if (allSelected) setSelected(new Set())
    else setSelected(new Set(items.map((i) => i.orderId)))
  }

  const selectedIds = useMemo(
    () => [...selected].filter((id) => items.some((i) => i.orderId === id)),
    [selected, items],
  )

  /** Drop a scanned order from the cached queue immediately; carriers recount locally. */
  function removeOrderFromCache(orderId: string) {
    qc.setQueryData<EtiquetageQueue>(queueKey, (prev) => {
      if (!prev) return prev
      const itemsNext = prev.items.filter((i) => i.orderId !== orderId)
      if (itemsNext.length === prev.items.length) return prev
      const counts = new Map<string, { id: string | null; name: string; count: number }>()
      for (const it of itemsNext) {
        const key = it.carrier?.id ?? '__none__'
        const cur = counts.get(key) ?? {
          id: it.carrier?.id ?? null,
          name: it.carrier?.name ?? t('wmsEtiquetage.carrierNone'),
          count: 0,
        }
        cur.count += 1
        counts.set(key, cur)
      }
      return {
        items: itemsNext,
        carriers: [...counts.values()].sort((a, b) => a.name.localeCompare(b.name)),
        total: itemsNext.length,
      }
    })
  }

  async function onPrint() {
    if (!token || !selectedIds.length) return
    setBusy(true)
    try {
      const { orderIds } = await etiquetageBatchPrint(token, selectedIds)
      await printLabelsFromClick(token, orderIds)
      toast.success(t('wmsEtiquetage.printSelected', { n: orderIds.length }))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('wmsEtiquetage.error'))
    } finally {
      setBusy(false)
      refocusScan()
    }
  }

  async function onScanSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!token || !scan.trim() || busy) return
    const raw = scan.trim()
    // New scan clears previous flash (ok or err stays until then).
    setFlash(null)
    setBusy(true)
    setScan('')
    try {
      const res = await etiquetageScan(token, { labelBarcode: raw, warehouseId })
      const ref = res.externalNumber?.trim() || res.trackingNumber?.trim() || res.orderId.slice(0, 10)
      // Local row update first — show result without waiting for a full queue reload.
      removeOrderFromCache(res.orderId)
      setSelected((prev) => {
        if (!prev.has(res.orderId)) return prev
        const next = new Set(prev)
        next.delete(res.orderId)
        return next
      })
      scanBeep('ok')
      setFlash({ tone: 'ok', text: t('wmsEtiquetage.scanOk', { ref }) })
      if (scope) {
        void qc.invalidateQueries({
          queryKey: queryKeys.orders.wmsHandouts(scope, 'etiquetage'),
        })
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? apiMessageText(err.body as { message?: string; messageCode?: string; messageParams?: Record<string, string | number> } | null, locale, t, err.message)
          : err instanceof Error
            ? err.message
            : t('wmsEtiquetage.error')
      const text = t('wmsEtiquetage.scanErr', { message: msg || t('wmsEtiquetage.error') })
      scanBeep('err')
      setFlash({ tone: 'err', text })
    } finally {
      setBusy(false)
      refocusScan()
    }
  }

  if (whLoading || (!q.data && q.isLoading)) return <TablePageSkeleton />

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">{t('wmsEtiquetage.title')}</h2>
          <p className="text-sm text-neutral-500">{t('wmsEtiquetage.subtitle')}</p>
        </div>
        <form onSubmit={onScanSubmit} className="flex flex-wrap items-center gap-2">
          <Input
            ref={scanRef}
            value={scan}
            onChange={(e) => setScan(e.target.value)}
            placeholder={t('wmsEtiquetage.scanPlaceholder')}
            aria-label={t('wmsEtiquetage.scanLabel')}
            className="h-9 w-56 font-mono text-sm"
            autoComplete="off"
            // Keep enabled so USB scanners can keep typing + Enter while a request finishes.
          />
          <Button type="submit" size="sm" disabled={busy || !scan.trim()}>
            <ScanBarcode className="size-4" />
            {t('wmsEtiquetage.scanLabel')}
          </Button>
        </form>
      </div>

      {flash ? (
        <div
          role={flash.tone === 'err' ? 'alert' : 'status'}
          className={cn(
            'sticky top-0 z-20 flex items-center gap-2 rounded-xl border px-3 py-3 text-sm font-semibold shadow-sm',
            flash.tone === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-100'
              : 'border-red-300 bg-red-100 text-red-950 dark:border-red-800/60 dark:bg-red-950/60 dark:text-red-50',
          )}
        >
          {flash.tone === 'ok' ? <Check className="size-5 shrink-0" /> : <X className="size-5 shrink-0" />}
          <span>{flash.text}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          className={FILTER_CLASS}
          value={carrierId || '__all__'}
          aria-label={t('wmsEtiquetage.col.carrier')}
          onValueChange={(v) => setCarrierId(!v || v === '__all__' ? '' : v)}
        >
          <FilterSelectItem value="__all__">{t('wmsEtiquetage.carrierAll')}</FilterSelectItem>
          {carriers.map((c) => (
            <FilterSelectItem key={c.id ?? '__none__'} value={c.id ?? '__none__'}>
              {c.id ? c.name : t('wmsEtiquetage.carrierNone')} ({c.count})
            </FilterSelectItem>
          ))}
        </FilterSelect>
        <Button size="sm" variant="secondary" disabled={busy || !selectedIds.length} onClick={() => void onPrint()}>
          <Printer className="size-4" />
          {t('wmsEtiquetage.printSelected', { n: selectedIds.length })}
        </Button>
      </div>

      {q.isError && !q.data ? (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200"
        >
          {t('wmsEtiquetage.error')}
          <Button size="sm" variant="secondary" onClick={() => void q.refetch()}>
            {t('wmsEtiquetage.retry')}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Tag} title={t('wmsEtiquetage.empty')} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-xs uppercase tracking-[0.04em] text-neutral-500">
              <tr>
                <th className="px-3 py-2 text-start">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={() => toggleAll()}
                    aria-label={t('wmsEtiquetage.col.order')}
                  />
                </th>
                <th className="px-3 py-2 text-start font-medium">{t('wmsEtiquetage.col.order')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('wmsEtiquetage.col.customer')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('wmsEtiquetage.col.carrier')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('wmsEtiquetage.col.bags')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const checked = selected.has(row.orderId)
                return (
                  <tr
                    key={row.orderId}
                    className={cn(
                      'border-t border-neutral-100 dark:border-white/[0.06]',
                      checked && 'bg-neutral-50 dark:bg-white/[0.03]',
                    )}
                  >
                    <td className="px-3 py-2">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => {
                          setSelected((prev) => {
                            const next = new Set(prev)
                            if (next.has(row.orderId)) next.delete(row.orderId)
                            else next.add(row.orderId)
                            return next
                          })
                        }}
                        aria-label={row.externalNumber ?? row.orderId}
                      />
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {row.externalNumber || row.trackingNumber || row.orderId.slice(0, 10)}
                    </td>
                    <td className="px-3 py-2">{row.customerName ?? '—'}</td>
                    <td className="px-3 py-2 text-neutral-600 dark:text-neutral-300">
                      {row.carrier?.name ?? t('wmsEtiquetage.carrierNone')}
                    </td>
                    <td className="px-3 py-2">
                      <ul className="flex flex-col gap-1.5">
                        {row.bags.map((b) => (
                          <li key={b.templateId} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="tabular-nums text-base font-semibold text-foreground">
                              {t('wmsEtiquetage.bagsDetail', { count: b.qty, name: b.name })}
                            </span>
                            <span className="font-mono text-[11px] text-neutral-500">
                              {t('wmsEtiquetage.bagsCode', { code: b.code })}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1.5 text-xs font-medium text-neutral-500">
                        {(row.bagsTotal ?? row.bags.reduce((s, b) => s + b.qty, 0)) <= 1
                          ? t('wmsEtiquetage.bagsSummaryOne')
                          : t('wmsEtiquetage.bagsSummary', {
                              bags: row.bagsTotal ?? row.bags.reduce((s, b) => s + b.qty, 0),
                            })}
                      </p>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
