import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, FileSpreadsheet, Minus, Plus, X } from 'lucide-react'
import { useRetainedValue } from '@afterlead/ui'

import { ActionFooter } from '@/components/ui/action-footer'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldHelp,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
} from '@/components/ui/sheet'
import {
  adjustStock,
  fetchWarehouses,
  fetchWmsTree,
  importStockCsv,
  receiveStock,
  searchVariants,
  transferStock,
  type VariantSearchHit,
  type WarehouseRow,
  type WmsTreeLocation,
} from '@/lib/inventory-api'
import { operationalWarehouses } from '@/lib/wms-warehouse'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { SearchResults } from '@/components/ui/search-results'
import { useVariantSearch } from '@/lib/use-variant-search'
import { variantSubtitle } from '@/lib/variant-display'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { ADJUST_REASON_IDS } from '@/pages/products/stock-adjust-reasons'
import { cn } from '@/lib/utils'
import { btnSecondary } from '@/pages/products/products-ui'
import { sx } from '@/pages/settings/settings-ui'

const ADJUST_REASONS: Array<{ id: string; label: MessageKey }> = [
  { id: ADJUST_REASON_IDS.inventory, label: 'productsUi.stock.reason.inventory' },
  { id: ADJUST_REASON_IDS.breakage, label: 'productsUi.stock.reason.breakage' },
  { id: ADJUST_REASON_IDS.loss, label: 'productsUi.stock.reason.loss' },
  { id: ADJUST_REASON_IDS.correction, label: 'productsUi.stock.reason.correction' },
]

export type StockDrawerKind = 'receive' | 'adjust' | 'transfer' | 'csv'

type LineDraft = {
  variantId: string
  productTitle: string
  variantTitle: string
  sku: string | null
  imageUrl: string | null
  /** Dispo entrepôt source (ou unique). */
  sourceAvailable: number
  /** Dispo entrepôt destination (transfert). */
  destAvailable: number
  /**
   * receive / transfer : quantité à appliquer (≥ 1).
   * adjust : nouvelle quantité absolue (≥ 0).
   */
  qty: number
  unitCost: string
  locationId: string
}

export type StockInitialLine = {
  variantId: string
  label?: string
  productTitle?: string
  variantTitle?: string
  sku?: string | null
  imageUrl?: string | null
  available?: number
  sourceAvailable?: number
  destAvailable?: number
  byWarehouse?: Array<{ warehouseId: string; available: number }>
  qty?: number
}

type Props = {
  token: string
  open: StockDrawerKind | null
  onClose: () => void
  onDone: (meta?: { kind: 'receive' | 'adjust' | 'transfer'; totalUnits: number }) => void
  lockedReason?: string | null
  initialLines?: StockInitialLine[]
  defaultWarehouseId?: string | null
  locationsOn?: boolean
}

function availIn(
  byWarehouse: Array<{ warehouseId: string; available: number }> | undefined,
  warehouseId: string,
  fallback = 0,
) {
  if (!warehouseId) return fallback
  return byWarehouse?.find((w) => w.warehouseId === warehouseId)?.available ?? fallback
}

export function StockActionsDialogs({
  token,
  open,
  onClose,
  onDone,
  lockedReason,
  initialLines,
  defaultWarehouseId,
  locationsOn,
}: Props) {
  const { t } = useI18n()
  const [lines, setLines] = useState<LineDraft[]>([])
  const [search, setSearch] = useState('')
  const [reason, setReason] = useState('')
  const [noteOpen, setNoteOpen] = useState(false)
  const [adjustReason, setAdjustReason] = useState<string>(ADJUST_REASON_IDS.inventory)
  const [csv, setCsv] = useState('sku,qty,warehouse\n')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [fromId, setFromId] = useState('')
  const [toId, setToId] = useState('')
  const [shelves, setShelves] = useState<WmsTreeLocation[]>([])
  const searchRef = useRef<HTMLInputElement>(null)

  const mode = useRetainedValue(open)
  const isDrawer = open === 'receive' || open === 'adjust' || open === 'transfer'
  const multiWh = warehouses.length > 1
  const showWhSelect = open === 'receive' || (open === 'adjust' && multiWh)
  const sourceWhId = open === 'transfer' ? fromId : fromId

  const variantSearch = useVariantSearch({
    token,
    query: search,
    warehouseId: sourceWhId || undefined,
    stockable: true,
    enabled: search.trim().length > 0,
  })
  const hits = variantSearch.items
  const searchPanelOpen = search.trim().length > 0

  useEffect(() => {
    if (!open) return
    void fetchWarehouses(token)
      .then((list) => {
        const active = operationalWarehouses(list).filter((w) => !w.archivedAt && w.active)
        setWarehouses(active)
        const def =
          defaultWarehouseId ||
          active.find((w) => w.isDefault)?.id ||
          active[0]?.id ||
          ''
        const other = active.find((w) => w.id !== def)?.id || ''
        setFromId(def)
        setToId(other)
      })
      .catch(() => setWarehouses([]))

    setSearch('')
    setReason('')
    setNoteOpen(false)
    setAdjustReason(ADJUST_REASON_IDS.inventory)
    setError(null)
    setShelves([])
    if (isDrawer) {
      window.setTimeout(() => searchRef.current?.focus(), 80)
    }
  }, [open, token, defaultWarehouseId, isDrawer])

  useEffect(() => {
    if (open !== 'receive' || !locationsOn || !fromId) {
      setShelves([])
      return
    }
    void fetchWmsTree(token, fromId)
      .then((tree) => {
        const locs = tree.zones.flatMap((z) => z.locations).filter((l) => l.pickable !== false)
        setShelves(locs)
      })
      .catch(() => setShelves([]))
  }, [open, locationsOn, fromId, token])

  // Préremplir lignes une fois l’entrepôt source connu.
  useEffect(() => {
    if (!open || open === 'csv') return
    if (!initialLines?.length) {
      setLines([])
      return
    }
    if (!fromId) return
    setLines(
      initialLines
        .filter((l) => l.variantId)
        .map((l) => {
          const src =
            l.sourceAvailable ??
            availIn(l.byWarehouse, fromId, l.available ?? 0)
          const dest = l.destAvailable ?? availIn(l.byWarehouse, toId, 0)
          return {
            variantId: l.variantId,
            productTitle: l.productTitle || l.label || t('productsUi.stock.productFallback'),
            variantTitle: l.variantTitle || '',
            sku: l.sku ?? null,
            imageUrl: l.imageUrl ?? null,
            sourceAvailable: src,
            destAvailable: dest,
            qty:
              open === 'adjust'
                ? Math.max(0, Math.trunc(l.qty ?? src))
                : Math.max(1, Math.trunc(l.qty ?? 1)),
            unitCost: '',
            locationId: '',
          }
        }),
    )
    // initialLines identity changes on each open — intentional
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fromId])

  // Recalcul dispos si on change De / Vers (transfert).
  useEffect(() => {
    if (open !== 'transfer' || !fromId) return
    let cancelled = false
    setLines((current) => {
      if (!current.length) return current
      void (async () => {
        const next = await Promise.all(
          current.map(async (line) => {
            try {
              const rows = await searchVariants(
                token,
                line.sku || line.productTitle,
                fromId,
                { stockable: true },
              )
              const hit = rows.find((r) => r.id === line.variantId)
              if (!hit) return line
              const src = availIn(hit.byWarehouse, fromId, hit.available ?? undefined)
              return {
                ...line,
                sourceAvailable: src,
                destAvailable: availIn(hit.byWarehouse, toId, 0),
                qty: Math.min(Math.max(1, line.qty), Math.max(1, src || 1)),
              }
            } catch {
              return line
            }
          }),
        )
        if (!cancelled) setLines(next)
      })()
      return current
    })
    return () => {
      cancelled = true
    }
  }, [open, fromId, toId, token])

  const totals = useMemo(() => {
    const units = lines.reduce((s, l) => {
      if (open === 'adjust') return s + Math.abs(l.qty - l.sourceAvailable)
      return s + l.qty
    }, 0)
    return { units, products: lines.length }
  }, [lines, open])

  const hasQtyError = useMemo(() => {
    if (open !== 'transfer') return false
    return lines.some((l) => l.qty > l.sourceAvailable)
  }, [lines, open])

  function addHit(hit: VariantSearchHit) {
    const srcAvail = availIn(hit.byWarehouse, sourceWhId, hit.available ?? undefined)
    if (open === 'transfer' && srcAvail <= 0) return
    setLines((prev) => {
      const existing = prev.find((l) => l.variantId === hit.id)
      if (existing) {
        return prev.map((l) => {
          if (l.variantId !== hit.id) return l
          if (open === 'adjust') {
            return { ...l, qty: l.qty + 1, sourceAvailable: srcAvail }
          }
          if (open === 'transfer') {
            return {
              ...l,
              sourceAvailable: srcAvail,
              destAvailable: availIn(hit.byWarehouse, toId, l.destAvailable),
              qty: Math.min(l.sourceAvailable, l.qty + 1),
            }
          }
          return { ...l, qty: l.qty + 1, sourceAvailable: srcAvail }
        })
      }
      return [
        ...prev,
        {
          variantId: hit.id,
          productTitle: hit.product.title,
          variantTitle: hit.title,
          sku: hit.sku,
          imageUrl: hit.imageUrl ?? hit.product.imageUrl,
          sourceAvailable: srcAvail,
          destAvailable: availIn(hit.byWarehouse, toId, 0),
          qty: open === 'adjust' ? srcAvail : 1,
          unitCost: '',
          locationId: '',
        },
      ]
    })
    setSearch('')
    searchRef.current?.focus()
  }

  async function onSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const q = search.trim()
    if (!q) return
    try {
      const rows = await searchVariants(token, q, sourceWhId || undefined, { stockable: true })
      const exact =
        rows.find((r) => r.exactMatch) ||
        rows.find(
          (r) =>
            r.sku?.toLowerCase() === q.toLowerCase() ||
            r.barcode?.toLowerCase() === q.toLowerCase(),
        )
      const candidate = exact || rows[0]
      if (!candidate) return
      if (open === 'transfer' && availIn(candidate.byWarehouse, sourceWhId, candidate.available ?? undefined) <= 0) {
        return
      }
      addHit(candidate)
    } catch {
      /* ignore */
    }
  }

  function swapWarehouses() {
    setFromId(toId)
    setToId(fromId)
  }

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      if (open === 'csv') {
        const res = await importStockCsv(
          token,
          csv,
          reason || 'import_csv',
          fromId || undefined,
        )
        if (res.errors?.length) setError(res.errors.join('; '))
        onDone()
        onClose()
        return
      }
      if (!lines.length) throw new Error(t('productsUi.stock.addOneProduct'))
      if (open === 'transfer') {
        if (!fromId || !toId || fromId === toId) throw new Error(t('productsUi.stock.twoWarehouses'))
        if (hasQtyError) throw new Error(t('productsUi.stock.overSource'))
        const parsed = lines.map((l) => ({
          variantId: l.variantId,
          qty: Math.max(1, Math.min(l.sourceAvailable, Math.trunc(l.qty))),
        }))
        await transferStock(token, {
          fromWarehouseId: fromId,
          toWarehouseId: toId,
          lines: parsed,
          reason: reason || undefined,
        })
        onDone({ kind: 'transfer', totalUnits: totals.units })
        onClose()
        return
      }
      if (open === 'receive') {
        const t0 = performance.now()
        const parsed = lines.map((l) => ({
          variantId: l.variantId,
          qty: Math.max(1, Math.trunc(l.qty)),
          ...(l.unitCost.trim() && Number.isFinite(Number(l.unitCost))
            ? { unitCost: Number(l.unitCost) }
            : {}),
          ...(l.locationId ? { locationId: l.locationId } : {}),
        }))
        const res = await receiveStock(token, {
          lines: parsed,
          reason: reason || undefined,
          warehouseId: fromId || undefined,
        })
        const elapsed = Math.round(performance.now() - t0)
        console.info(`[receive] client ${elapsed}ms server ${res.elapsedMs ?? '—'}ms`)
        onDone({ kind: 'receive', totalUnits: totals.units })
        onClose()
        return
      }
      if (open === 'adjust') {
        const parsed = lines
          .map((l) => ({
            variantId: l.variantId,
            qty: Math.trunc(l.qty) - l.sourceAvailable,
          }))
          .filter((l) => l.qty !== 0)
        if (!parsed.length) throw new Error(t('productsUi.stock.noChange'))
        await adjustStock(token, {
          lines: parsed,
          reason: adjustReason,
          warehouseId: fromId || undefined,
        })
        onDone({
          kind: 'adjust',
          totalUnits: parsed.reduce((s, l) => s + Math.abs(l.qty), 0),
        })
        onClose()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('productsUi.error'))
    } finally {
      setBusy(false)
    }
  }

  if (!mode) return null

  if (mode === 'csv') {
    return (
      <ModalShell
        open={Boolean(open)}
        title={t('productsUi.stock.csvTitle')}
        subtitle={t('productsUi.stock.csvSubtitle')}
        icon={<FileSpreadsheet className="size-4" strokeWidth={2} />}
        onClose={onClose}
        busy={busy}
        error={error}
        lockedReason={lockedReason}
        confirmLabel={t('productsUi.stock.confirm')}
        onSubmit={() => void submit()}
      >
        {warehouses.length ? (
          <div>
            <ModalFieldLabel>{t('productsUi.stock.warehouse')}</ModalFieldLabel>
            <Select value={fromId || undefined} onValueChange={setFromId}>
              <SelectTrigger className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {warehouses.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                    {w.isDefault ? t('productsUi.stock.defaultSuffix') : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div>
          <ModalFieldLabel htmlFor="stock-csv">{t('productsUi.stock.csvField')}</ModalFieldLabel>
          <textarea
            id="stock-csv"
            className={cn(sx.control, 'h-40 min-h-[10rem] resize-y bg-neutral-50 p-2 font-mono text-body-sm')}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
          />
        </div>
        <div>
          <ModalFieldLabel htmlFor="stock-csv-note">{t('productsUi.stock.noteOptional')}</ModalFieldLabel>
          <input
            id="stock-csv-note"
            className={sx.control}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </ModalShell>
    )
  }

  const copy =
    mode === 'receive'
      ? {
          title: t('productsUi.stock.receive.title'),
          subtitle: t('productsUi.stock.receive.subtitle'),
          noteHint: t('productsUi.stock.receive.noteHint'),
          notePlaceholder: t('productsUi.stock.receive.notePh'),
          primary: (n: number) => t('productsUi.stock.receive.primary', { count: n }),
        }
      : mode === 'transfer'
        ? {
            title: t('productsUi.stock.transfer.title'),
            subtitle: t('productsUi.stock.transfer.subtitle'),
            noteHint: t('productsUi.stock.addNote'),
            notePlaceholder: t('productsUi.stock.transfer.notePh'),
            primary: (n: number) => t('productsUi.stock.transfer.primary', { count: n }),
          }
        : {
            title: t('productsUi.stock.adjust.title'),
            subtitle: t('productsUi.stock.adjust.subtitle'),
            noteHint: t('productsUi.stock.addNote'),
            notePlaceholder: t('productsUi.stock.adjust.notePh'),
            primary: () => t('productsUi.stock.adjust.primary'),
          }

  const fromWh = warehouses.find((w) => w.id === fromId)
  const toWh = warehouses.find((w) => w.id === toId)

  return (
    <Sheet
      open={Boolean(open)}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        className="flex w-full flex-col gap-0 overflow-hidden bg-surface-2 p-0 sm:max-w-[520px]"
      >
        <ModalHeader title={copy.title} description={copy.subtitle} onClose={onClose} />

        <ModalBody className="min-h-0 flex-1 space-y-4">
          {lockedReason ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-body-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
              {lockedReason}
            </p>
          ) : null}

          {mode === 'adjust' ? (
            <div>
              <ModalFieldLabel>{t('productsUi.stock.reason')}</ModalFieldLabel>
              <Select value={adjustReason} onValueChange={setAdjustReason}>
                <SelectTrigger className="h-10 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ADJUST_REASONS.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {t(r.label)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {mode === 'transfer' ? (
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <ModalFieldLabel>{t('productsUi.stock.from')}</ModalFieldLabel>
                <Select
                  value={fromId || undefined}
                  onValueChange={(next) => {
                    setFromId(next)
                    if (next === toId) {
                      setToId(warehouses.find((w) => w.id !== next)?.id || '')
                    }
                  }}
                >
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <button
                type="button"
                className={cn(btnSecondary, 'mb-0 size-10 shrink-0 p-0')}
                title={t('productsUi.stock.swap')}
                onClick={swapWarehouses}
                disabled={warehouses.length < 2}
              >
                <ArrowLeftRight className="size-4" />
              </button>
              <div className="min-w-0 flex-1">
                <ModalFieldLabel>{t('productsUi.stock.to')}</ModalFieldLabel>
                <Select value={toId || undefined} onValueChange={setToId}>
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id} disabled={w.id === fromId}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : null}

          {showWhSelect ? (
            <div>
              <ModalFieldLabel>
                {open === 'receive' ? t('reception.libre.warehouse') : t('productsUi.stock.warehouse')}
              </ModalFieldLabel>
              <Select value={fromId || undefined} onValueChange={setFromId}>
                <SelectTrigger className="h-10 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                      {w.isDefault ? t('productsUi.stock.defaultSuffix') : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <Popover open={searchPanelOpen}>
            <PopoverAnchor asChild>
              <input
                type="search"
                name="app-search"
                autoComplete="off"
                ref={searchRef}
                className={cn(sx.control, 'h-11 rounded-xl px-3.5')}
                placeholder={t('productsUi.stock.addProductPh')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => void onSearchKeyDown(e)}
                disabled={Boolean(lockedReason)}
              />
            </PopoverAnchor>
            <PopoverContent
              align="start"
              className="w-[var(--radix-popover-trigger-width)] overflow-hidden p-0"
              onOpenAutoFocus={(event) => event.preventDefault()}
              onInteractOutside={(event) => {
                if (event.target === searchRef.current) event.preventDefault()
              }}
            >
              <SearchResults
                query={search}
                isPending={variantSearch.isPending}
                isFetching={variantSearch.isFetching}
                isFetched={variantSearch.isFetched}
                itemCount={hits.length}
                isError={variantSearch.isError}
                onRetry={() => void variantSearch.refetch()}
                rowKind="product"
                listProps={{ className: 'max-h-64 overflow-auto' }}
              >
                {hits.map((h) => {
                  const sub = variantSubtitle(h.title)
                  const srcAvail = availIn(h.byWarehouse, sourceWhId, h.available ?? undefined)
                  const disabled = mode === 'transfer' && srcAvail <= 0
                  return (
                    <li key={h.id}>
                      <button
                        type="button"
                        disabled={disabled}
                        className={cn(
                          'flex w-full items-center gap-3 px-3 py-2.5 text-left',
                          disabled
                            ? 'cursor-not-allowed opacity-45'
                            : 'hover:bg-neutral-50 dark:hover:bg-white/[0.04]',
                        )}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => addHit(h)}
                      >
                        <Thumb src={h.imageUrl ?? h.product.imageUrl} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-body-md text-neutral-900 dark:text-neutral-100">
                            {h.product.title}
                            {sub ? (
                              <span className="font-normal text-neutral-500"> · {sub}</span>
                            ) : null}
                          </p>
                          <p className="truncate text-body-xs text-neutral-500">
                            {h.sku ? t('productsUi.stock.sku', { sku: h.sku }) : t('productsUi.stock.noSku')}
                            {' · '}
                            {t('productsUi.stock.available', { count: srcAvail })}
                            {disabled ? t('productsUi.stock.unavailableHere') : ''}
                          </p>
                        </div>
                      </button>
                    </li>
                  )
                })}
              </SearchResults>
            </PopoverContent>
          </Popover>

          <ul className="space-y-2">
            {lines.map((line) => {
              const sub = variantSubtitle(line.variantTitle)
              const over = mode === 'transfer' && line.qty > line.sourceAvailable
              return (
                <li
                  key={line.variantId}
                  className="flex items-start gap-3 rounded-xl border border-neutral-200 p-3 dark:border-white/10"
                >
                  <Thumb src={line.imageUrl} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-body-md text-neutral-900 dark:text-neutral-100">
                          {line.productTitle}
                          {sub ? (
                            <span className="font-normal text-neutral-500"> · {sub}</span>
                          ) : null}
                        </p>
                        {line.sku ? (
                          <p className="text-body-xs text-neutral-500">{t('productsUi.stock.sku', { sku: line.sku })}</p>
                        ) : null}
                        <p className="mt-1 text-body-sm text-neutral-600 dark:text-neutral-400">
                          {mode === 'transfer' ? (
                            <span className="tabular-nums">
                              {fromWh?.name ?? t('productsUi.stock.source')} {line.sourceAvailable} →{' '}
                              {Math.max(0, line.sourceAvailable - line.qty)}
                              {' · '}
                              {toWh?.name ?? t('productsUi.stock.destination')} {line.destAvailable} →{' '}
                              {line.destAvailable + line.qty}
                            </span>
                          ) : mode === 'adjust' ? (
                            <span className="tabular-nums">
                              {t('productsUi.stock.newQty', { from: line.sourceAvailable, to: line.qty })}
                            </span>
                          ) : (
                            <span className="tabular-nums">
                              {t('productsUi.stock.currentStock', { from: line.sourceAvailable })}{' '}
                              {line.sourceAvailable + line.qty}
                            </span>
                          )}
                        </p>
                        {over ? (
                          <p className="mt-0.5 text-body-xs text-red-600">
                            {t('productsUi.stock.maxInSource', { count: line.sourceAvailable })}
                          </p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-white/10"
                        aria-label={t('productsUi.stock.remove')}
                        onClick={() =>
                          setLines((prev) => prev.filter((l) => l.variantId !== line.variantId))
                        }
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        className={cn(btnSecondary, 'size-8 p-0')}
                        onClick={() =>
                          setLines((prev) =>
                            prev.map((l) => {
                              if (l.variantId !== line.variantId) return l
                              if (mode === 'adjust') {
                                return { ...l, qty: Math.max(0, l.qty - 1) }
                              }
                              return { ...l, qty: Math.max(1, l.qty - 1) }
                            }),
                          )
                        }
                      >
                        <Minus className="size-3.5" />
                      </button>
                      <input
                        className={cn(
                          sx.control,
                          'h-8 w-16 px-1 text-center tabular-nums',
                          over && 'border-red-400 focus:border-red-500 focus:ring-red-500/20 dark:border-red-500',
                        )}
                        value={line.qty}
                        onChange={(e) => {
                          const n = Math.trunc(Number(e.target.value))
                          if (!Number.isFinite(n)) return
                          setLines((prev) =>
                            prev.map((l) => {
                              if (l.variantId !== line.variantId) return l
                              if (mode === 'adjust') return { ...l, qty: Math.max(0, n) }
                              if (mode === 'transfer') {
                                return { ...l, qty: Math.max(1, n) }
                              }
                              return { ...l, qty: Math.max(1, n) }
                            }),
                          )
                        }}
                      />
                      {mode === 'receive' ? (
                        <input
                          className={cn(sx.control, 'h-8 w-24 px-2 tabular-nums')}
                          inputMode="decimal"
                          placeholder={t('reception.libre.unitCost')}
                          aria-label={t('reception.libre.unitCost')}
                          value={line.unitCost}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l) =>
                                l.variantId === line.variantId ? { ...l, unitCost: e.target.value } : l,
                              ),
                            )
                          }
                        />
                      ) : null}
                      {mode === 'receive' && locationsOn && shelves.length ? (
                        <Select
                          value={line.locationId || undefined}
                          onValueChange={(next) =>
                            setLines((prev) =>
                              prev.map((l) => (l.variantId === line.variantId ? { ...l, locationId: next } : l)),
                            )
                          }
                        >
                          <SelectTrigger className="h-8 w-32">
                            <SelectValue placeholder={t('reception.libre.shelf')} />
                          </SelectTrigger>
                          <SelectContent>
                            {shelves.map((s) => (
                              <SelectItem key={s.id} value={s.id}>
                                {s.code}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : null}
                      <button
                        type="button"
                        className={cn(btnSecondary, 'size-8 p-0')}
                        onClick={() =>
                          setLines((prev) =>
                            prev.map((l) => {
                              if (l.variantId !== line.variantId) return l
                              if (mode === 'transfer') {
                                return {
                                  ...l,
                                  qty: Math.min(l.sourceAvailable, l.qty + 1),
                                }
                              }
                              return { ...l, qty: l.qty + 1 }
                            }),
                          )
                        }
                      >
                        <Plus className="size-3.5" />
                      </button>
                      {mode === 'adjust' ? (
                        <span className="ms-1 text-body-xs text-neutral-500">{t('productsUi.stock.newQtyShort')}</span>
                      ) : null}
                    </div>
                  </div>
                </li>
              )
            })}
            {!lines.length ? (
              <li className="rounded-xl border border-dashed border-neutral-200 px-3 py-8 text-center text-body-md text-neutral-500 dark:border-white/10">
                {t('productsUi.stock.emptyLines')}
              </li>
            ) : null}
          </ul>

          {noteOpen ? (
            <input
              className={cn(sx.control, 'h-10')}
              placeholder={copy.notePlaceholder}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              autoFocus
            />
          ) : open !== 'adjust' ? (
            <button
              type="button"
              className="text-button text-neutral-600 underline-offset-2 hover:underline dark:text-neutral-300"
              onClick={() => setNoteOpen(true)}
            >
              {copy.noteHint}
            </button>
          ) : null}

          {error ? <p className="text-button text-red-600">{error}</p> : null}

          <p className="text-body-sm tabular-nums text-neutral-500">
            {t('productsUi.stock.totals', { units: totals.units, products: totals.products })}
          </p>
        </ModalBody>

        <ActionFooter
          secondary={{
            id: 'cancel',
            label: t('common.cancel'),
            disabled: busy,
            onSelect: onClose,
          }}
          primary={{
            id: 'submit',
            label: copy.primary(totals.units),
            disabled:
              busy ||
              Boolean(lockedReason) ||
              !lines.length ||
              hasQtyError ||
              (mode === 'transfer' && (!fromId || !toId || fromId === toId)),
            onSelect: () => void submit(),
          }}
        />
      </SheetContent>
    </Sheet>
  )
}

function Thumb({ src }: { src: string | null | undefined }) {
  if (src) {
    return <img src={src} alt="" className="size-11 shrink-0 rounded-lg object-cover" />
  }
  return (
    <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-body-xs text-neutral-400 dark:bg-white/10">
      —
    </span>
  )
}

function ModalShell({
  open,
  title,
  subtitle,
  icon,
  children,
  onClose,
  onSubmit,
  busy,
  error,
  lockedReason,
  confirmLabel,
}: {
  open: boolean
  title: string
  subtitle: string
  icon?: React.ReactNode
  children: React.ReactNode
  onClose: () => void
  onSubmit: () => void
  busy: boolean
  error: string | null
  lockedReason?: string | null
  confirmLabel: string
}) {
  const { t } = useI18n()
  return (
    <Modal open={open} onOpenChange={(next) => !next && onClose()}>
      <ModalContent size="md">
        <ModalHeader icon={icon} title={title} description={subtitle} onClose={onClose} />
        <ModalBody>
          {lockedReason ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-body-sm text-amber-900">
              {lockedReason}
            </p>
          ) : null}
          {children}
          {error ? <ModalFieldHelp error>{error}</ModalFieldHelp> : null}
        </ModalBody>
        <ModalFooter
          cancelLabel={t('common.cancel')}
          onCancel={onClose}
          confirmLabel={confirmLabel}
          confirmLoading={busy}
          confirmDisabled={Boolean(lockedReason)}
          onConfirm={onSubmit}
        />
      </ModalContent>
    </Modal>
  )
}
