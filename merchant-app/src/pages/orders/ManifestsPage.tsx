import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, Eye, Lock, Plus, Printer, ScanLine, X } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { StoreBadge } from '@/components/layout/StoreSwitcher'
import { ScanBatchModal, type ScanBatchRow } from '@/components/scan/ScanBatchModal'
import { ManifestsPageSkeleton } from '@/components/skeletons/page-skeletons'
import { Button, IconButton } from '@/components/ui/button'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { addManifestItem } from '@/lib/scan-api'
import { postBordereauPrinted } from '@/lib/scan-dispatch-api'
import { useStoreScope } from '@/lib/use-store-scope'
import { MANIFEST_STATUS_KEYS } from '@/pages/orders/order-actions'
import {
  MANIFEST_CARRIER_ALL,
  MANIFEST_CARRIER_NONE,
  addOrdersToManifests,
  manifestCarrierOptions,
  matchesCarrierFilter,
} from '@/pages/orders/manifest-logic'
import {
  createManifest,
  createManifestFor,
  downloadManifestPdf,
  fetchManifestPrintData,
  fetchManifests,
  fetchUnmanifestedOrders,
  downloadPdfBlob,
  validateManifest,
  type ManifestPrintData,
  type ShippingManifestListItem,
  type UnmanifestedOrder,
} from '@/lib/shipping-api'
import { buildManifestPrintHtml, printManifestPayload } from '@/print/run-print'
import { cn } from '@/lib/utils'
import { FilterSelect, FilterSelectItem, useRetainedValue, RefreshIcon } from '@afterlead/ui'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'

export function ManifestsPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { boutiqueId: storeId } = useStoreScope()
  const [searchParams, setSearchParams] = useSearchParams()
  const [items, setItems] = useState<ShippingManifestListItem[]>([])
  const [pending, setPending] = useState<UnmanifestedOrder[]>([])
  const [carrierFilter, setCarrierFilter] = useState<string>(MANIFEST_CARRIER_ALL)
  const [addingIds, setAddingIds] = useState<ReadonlySet<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  const [scanRows, setScanRows] = useState<ScanBatchRow[]>([])
  const [preview, setPreview] = useState<{
    id: string
    code: string
    data: ManifestPrintData
    html: string
  } | null>(null)
  const previewShown = useRetainedValue(preview)

  const activeManifestId = searchParams.get('manifest')

  const scanTarget = useMemo(() => {
    if (activeManifestId) {
      const m = items.find((x) => x.id === activeManifestId && !x.locked)
      if (m) return m
    }
    return items.find((x) => !x.locked) ?? null
  }, [activeManifestId, items])

  const load = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const [res, unassigned] = await Promise.all([
        fetchManifests(token, storeId),
        fetchUnmanifestedOrders(token, storeId),
      ])
      setItems(res.items)
      setPending(unassigned.items)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('shippingUi.manifests.error'))
    } finally {
      setLoading(false)
    }
  }, [token, t, storeId])

  useEffect(() => {
    void load()
  }, [load])

  const carrierOptions = useMemo(() => manifestCarrierOptions(items, pending), [items, pending])
  const shownItems = useMemo(
    () => items.filter((m) => matchesCarrierFilter(m.carrierAccount, carrierFilter)),
    [items, carrierFilter],
  )
  const shownPending = useMemo(
    () => pending.filter((o) => matchesCarrierFilter(o.carrierAccount, carrierFilter)),
    [pending, carrierFilter],
  )
  const carrierName = (account: { name: string } | null | undefined) =>
    account?.name ?? t('shippingUi.manifests.noCarrier')
  const warehouseName = (warehouse: { name: string } | null | undefined) =>
    warehouse?.name ?? t('shippingUi.manifests.noWarehouse')

  /** Each order joins an open manifest of its carrier, else a new one (one per carrier + warehouse). */
  async function onAddToManifest(orders: UnmanifestedOrder[]) {
    if (!token || orders.length === 0) return
    setAddingIds(new Set(orders.map((o) => o.id)))
    setError(null)
    setNotice(null)
    const { added, failures } = await addOrdersToManifests(orders, {
      manifests: items,
      preferredId: activeManifestId,
      create: (o) => createManifestFor(token, o),
      add: (manifestId, orderId) => addManifestItem(token, manifestId, orderId),
    })
    if (added) setNotice(t('shippingUi.manifests.pending.added', { count: added }))
    const first = failures[0]
    if (first) {
      setError(
        `${first.order.externalNumber ?? first.order.id} — ${first.error instanceof Error ? first.error.message : t('shippingUi.manifests.pending.addError')}`,
      )
    }
    setAddingIds(new Set())
    await load()
  }

  async function onCreate() {
    if (!token) return
    try {
      await createManifest(token, {})
      setNotice(t('shippingUi.manifests.created'))
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('shippingUi.manifests.createError'))
    }
  }

  async function loadPrintData(m: ShippingManifestListItem) {
    if (!token) throw new Error(t('shippingUi.manifests.notAuthenticated'))
    const data = await fetchManifestPrintData(token, m.id)
    return { data, html: buildManifestPrintHtml(data) }
  }

  async function onPreview(m: ShippingManifestListItem) {
    setBusyId(m.id)
    setError(null)
    try {
      const { data, html } = await loadPrintData(m)
      setPreview({ id: m.id, code: m.code, data, html })
    } catch (e) {
      setError(e instanceof Error ? e.message : t('shippingUi.manifests.previewError'))
    } finally {
      setBusyId(null)
    }
  }

  async function onPrint(m: ShippingManifestListItem) {
    setBusyId(m.id)
    setError(null)
    try {
      const { data } = await loadPrintData(m)
      await printManifestPayload(data)
      // A bordereau (scan → send): the print is written to the history of its orders.
      if (data.bordereau) void postBordereauPrinted(token!, m.id).catch(() => undefined)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('shippingUi.manifests.printError'))
    } finally {
      setBusyId(null)
    }
  }

  async function onDownloadPdf(m: ShippingManifestListItem) {
    if (!token) return
    setBusyId(m.id)
    setError(null)
    try {
      const blob = await downloadManifestPdf(token, m.id)
      downloadPdfBlob(blob, t('shippingUi.manifests.pdfFileName', { code: m.code }))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('shippingUi.manifests.pdfError'))
    } finally {
      setBusyId(null)
    }
  }

  function closePreview() {
    setPreview(null)
  }

  async function onValidate(id: string) {
    if (!token) return
    setBusyId(id)
    try {
      const res = await validateManifest(token, id)
      if (res.validated) {
        setNotice(t('shippingUi.manifests.validated'))
      } else {
        const fails = res.results.filter((r) => !r.ok)
        setNotice(t('shippingUi.manifests.partial', { count: fails.length }))
      }
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('shippingUi.manifests.validateError'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 bg-surface-1 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-[22px] font-semibold text-neutral-900 dark:text-neutral-50">
          {t('orders.manifests')}
        </h1>
        <IconButton
          icon={<RefreshIcon spinning={loading} />}
          label={t('shippingUi.manifests.refresh')}
          variant="secondary"
          onClick={() => void load()}
        />
        <Button type="button" onClick={() => void onCreate()}>
          <Plus />
          {t('shippingUi.manifests.new')}
        </Button>
        {scanTarget ? (
          <button
            type="button"
            onClick={() => {
              setSearchParams((prev) => {
                const next = new URLSearchParams(prev)
                next.set('manifest', scanTarget.id)
                return next
              })
              setScanOpen(true)
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 px-3 text-[12px] font-medium dark:border-white/10"
          >
            <ScanLine className="size-3.5" />
            {t('shippingUi.manifests.scan')}
          </button>
        ) : null}
        {carrierOptions.length > 1 ? (
          <FilterSelect
            className="ms-auto h-8 min-w-[180px] rounded-lg border border-neutral-200 bg-white px-2.5 text-[12px] dark:border-white/10 dark:bg-white/[0.04]"
            value={carrierFilter}
            onValueChange={(next) => setCarrierFilter(next || MANIFEST_CARRIER_ALL)}
            aria-label={t('shippingUi.manifests.col.carrier')}
          >
            <FilterSelectItem value={MANIFEST_CARRIER_ALL}>{t('shippingUi.manifests.allCarriers')}</FilterSelectItem>
            {carrierOptions.map((o) => (
              <FilterSelectItem key={o.key} value={o.key}>
                {o.key === MANIFEST_CARRIER_NONE ? t('shippingUi.manifests.noCarrier') : o.name}
              </FilterSelectItem>
            ))}
          </FilterSelect>
        ) : null}
      </div>

      {notice ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-100">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900/40 dark:bg-red-950/30">
          {error}
        </p>
      ) : null}

      {loading && items.length === 0 && pending.length === 0 ? (
        <ManifestsPageSkeleton withHeader={false} />
      ) : (
        <section className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-neutral-800 dark:text-neutral-100">
              {t('shippingUi.manifests.pending.title', { count: shownPending.length })}
            </h2>
            {shownPending.length > 1 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={addingIds.size > 0}
                onClick={() => void onAddToManifest(shownPending)}
              >
                <Plus />
                {t('shippingUi.manifests.pending.addAll', { count: shownPending.length })}
              </Button>
            ) : null}
          </div>
          {shownPending.length === 0 ? (
            <p className="text-[12px] text-neutral-500">{t('shippingUi.manifests.pending.empty')}</p>
          ) : (
            <div className="max-h-72 overflow-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
              <table className="w-full min-w-[720px] text-left text-[13px]">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-white/[0.03]">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.pending.col.order')}</th>
                    <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.pending.col.customer')}</th>
                    <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.pending.col.city')}</th>
                    <th className="px-3 py-2 font-medium">{t('manifests.store.col')}</th>
                    <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.col.carrier')}</th>
                    <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.col.warehouse')}</th>
                    <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.pending.col.tracking')}</th>
                    <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.col.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shownPending.map((o) => (
                    <tr key={o.id} className="border-b border-neutral-100 dark:border-white/5">
                      <td className="px-3 py-2 font-mono font-medium">{o.externalNumber ?? o.id.slice(-8)}</td>
                      <td className="px-3 py-2">{o.customerName}</td>
                      <td className="px-3 py-2">{o.shippingCity || o.shippingGov || '—'}</td>
                      <td className="px-3 py-2">
                        <StoreBadge boutique={o.boutique} />
                      </td>
                      <td className="px-3 py-2">{carrierName(o.carrierAccount)}</td>
                      <td className="px-3 py-2">{warehouseName(o.warehouse)}</td>
                      <td className="px-3 py-2 font-mono text-[12px]">{o.trackingNumber || '—'}</td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          disabled={addingIds.size > 0}
                          onClick={() => void onAddToManifest([o])}
                          className="inline-flex h-7 items-center gap-1 rounded-md bg-neutral-900 px-2 text-[12px] text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
                        >
                          <Plus className="size-3" />
                          {t('shippingUi.manifests.pending.add')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {loading && items.length === 0 && pending.length === 0 ? null : shownItems.length === 0 ? (
        <p className="text-[13px] text-neutral-500">{t('shippingUi.manifests.empty')}</p>
      ) : (
        <div className="overflow-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-white/[0.03]">
              <tr>
                <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.col.code')}</th>
                <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.col.status')}</th>
                <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.col.carrier')}</th>
                <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.col.warehouse')}</th>
                <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.col.parcels')}</th>
                <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.col.courier')}</th>
                <th className="px-3 py-2 font-medium">{t('shippingUi.manifests.col.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {shownItems.map((m) => (
                <tr
                  key={m.id}
                  className={cn(
                    'border-b border-neutral-100 dark:border-white/5',
                    activeManifestId === m.id && 'bg-sky-50/60 dark:bg-sky-950/20',
                  )}
                >
                  <td className="px-3 py-2 font-mono font-medium">{m.code}</td>
                  <td className="px-3 py-2">
                    {MANIFEST_STATUS_KEYS[m.status] ? t(MANIFEST_STATUS_KEYS[m.status] as MessageKey) : m.status}
                    {m.locked ? (
                      <Lock className="ms-1 inline size-3 text-neutral-400" />
                    ) : null}
                  </td>
                  <td className="px-3 py-2">{carrierName(m.carrierAccount)}</td>
                  <td className="px-3 py-2">{warehouseName(m.warehouse)}</td>
                  <td className="px-3 py-2 tabular-nums">{m._count.items}</td>
                  <td className="px-3 py-2">{m.courierLabel || '—'}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void onPreview(m)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-neutral-200 px-2 text-[12px] dark:border-white/10"
                      >
                        <Eye className="size-3" />
                        {t('shippingUi.manifests.preview')}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void onPrint(m)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-neutral-200 px-2 text-[12px] dark:border-white/10"
                      >
                        <Printer className="size-3" />
                        {t('shippingUi.manifests.print')}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void onDownloadPdf(m)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-neutral-200 px-2 text-[12px] dark:border-white/10"
                      >
                        <Download className="size-3" />
                        {t('shippingUi.manifests.pdf')}
                      </button>
                      {!m.locked ? (
                        <button
                          type="button"
                          disabled={busyId === m.id || m._count.items === 0}
                          title={m._count.items === 0 ? t('shippingUi.manifests.emptyCannotValidate') : undefined}
                          onClick={() => void onValidate(m.id)}
                          className="inline-flex h-7 items-center rounded-md bg-neutral-900 px-2 text-[12px] text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
                        >
                          {t('shippingUi.manifests.validatePickup')}
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ScanBatchModal
        open={scanOpen}
        onOpenChange={setScanOpen}
        mode="manifest"
        manifestId={scanTarget?.id ?? null}
        rows={scanRows}
        onRowsChange={setScanRows}
        onApplied={() => {
          setNotice(t('shippingUi.manifests.parcelsAdded'))
          void load()
        }}
      />

      <Dialog open={preview != null} onOpenChange={(open) => !open && closePreview()}>
        <DialogContent
          overlayClassName="z-[90]"
          className="z-[90] h-full max-h-none w-full max-w-none rounded-none bg-surface-2 shadow-2xl sm:h-[92vh] sm:max-w-5xl sm:rounded-2xl"
        >
          {previewShown ? (
            <>
            <div className="flex shrink-0 items-center gap-2 border-b border-neutral-200 px-4 py-3 dark:border-white/10">
              <Eye className="size-4 text-neutral-500" />
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
                  {t('shippingUi.manifests.previewTitle', { code: previewShown.code })}
                </DialogTitle>
                <DialogDescription className="text-[12px] text-neutral-500">
                  {t('shippingUi.manifests.previewDesc')}
                </DialogDescription>
              </div>
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 text-[12px] font-medium dark:border-white/10"
                onClick={() => {
                  const m = items.find((x) => x.id === previewShown.id)
                  if (m) void onDownloadPdf(m)
                }}
              >
                <Download className="size-3.5" />
                {t('shippingUi.manifests.downloadPdf')}
              </button>
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 text-[12px] font-medium dark:border-white/10"
                onClick={() => void printManifestPayload(previewShown.data)}
              >
                <Printer className="size-3.5" />
                {t('shippingUi.manifests.print')}
              </button>
              <button
                type="button"
                aria-label={t('shippingUi.manifests.close')}
                className="inline-flex size-8 items-center justify-center rounded-lg border border-neutral-200 dark:border-white/10"
                onClick={closePreview}
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 bg-surface-1">
              <iframe
                title={t('shippingUi.manifests.previewTitle', { code: previewShown.code })}
                srcDoc={previewShown.html}
                className="h-full w-full border-0 bg-white"
              />
            </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
