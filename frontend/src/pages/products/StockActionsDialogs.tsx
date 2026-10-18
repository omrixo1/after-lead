import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeftRight, Loader2, Minus, Plus, X } from 'lucide-react'

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  adjustStock,
  fetchWarehouses,
  importStockCsv,
  receiveStock,
  searchVariants,
  transferStock,
  type VariantSearchHit,
  type WarehouseRow,
} from '@/lib/inventory-api'
import { variantSubtitle } from '@/lib/variant-display'
import { cn } from '@/lib/utils'
import { btnPrimary, btnSecondary } from '@/pages/products/products-ui'

const ADJUST_REASONS = [
  { id: 'Inventaire', label: 'Inventaire' },
  { id: 'Casse', label: 'Casse' },
  { id: 'Perte', label: 'Perte' },
  { id: 'Correction', label: 'Correction' },
] as const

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
}: Props) {
  const [lines, setLines] = useState<LineDraft[]>([])
  const [search, setSearch] = useState('')
  const [hits, setHits] = useState<VariantSearchHit[]>([])
  const [searchOpen, setSearchOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [noteOpen, setNoteOpen] = useState(false)
  const [adjustReason, setAdjustReason] = useState<string>('Inventaire')
  const [csv, setCsv] = useState('sku,qty,warehouse\n')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [fromId, setFromId] = useState('')
  const [toId, setToId] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const searchTimer = useRef<number | null>(null)

  const isDrawer = open === 'receive' || open === 'adjust' || open === 'transfer'
  const multiWh = warehouses.length > 1
  const showWhSelect = open === 'receive' || open === 'adjust' ? multiWh : false
  const sourceWhId = open === 'transfer' ? fromId : fromId

  useEffect(() => {
    if (!open) return
    void fetchWarehouses(token)
      .then((list) => {
        const active = list.filter((w) => !w.archivedAt && w.active)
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
    setHits([])
    setReason('')
    setNoteOpen(false)
    setAdjustReason('Inventaire')
    setError(null)
    if (isDrawer) {
      window.setTimeout(() => searchRef.current?.focus(), 80)
    }
  }, [open, token, defaultWarehouseId, isDrawer])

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
            productTitle: l.productTitle || l.label || 'Produit',
            variantTitle: l.variantTitle || '',
            sku: l.sku ?? null,
            imageUrl: l.imageUrl ?? null,
            sourceAvailable: src,
            destAvailable: dest,
            qty:
              open === 'adjust'
                ? Math.max(0, Math.trunc(l.qty ?? src))
                : Math.max(1, Math.trunc(l.qty ?? 1)),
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
              )
              const hit = rows.find((r) => r.id === line.variantId)
              if (!hit) return line
              const src = availIn(hit.byWarehouse, fromId, hit.available)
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
    const srcAvail = availIn(hit.byWarehouse, sourceWhId, hit.available)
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
        },
      ]
    })
    setSearch('')
    setHits([])
    setSearchOpen(false)
    searchRef.current?.focus()
  }

  function runSearch(q: string) {
    setSearch(q)
    if (searchTimer.current) window.clearTimeout(searchTimer.current)
    if (q.trim().length < 1) {
      setHits([])
      setSearchOpen(false)
      return
    }
    searchTimer.current = window.setTimeout(() => {
      void searchVariants(token, q.trim(), sourceWhId || undefined)
        .then((rows) => {
          setHits(rows)
          setSearchOpen(true)
        })
        .catch(() => {
          setHits([])
          setSearchOpen(false)
        })
    }, 120)
  }

  async function onSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const q = search.trim()
    if (!q) return
    try {
      const rows = await searchVariants(token, q, sourceWhId || undefined)
      const exact =
        rows.find((r) => r.exactMatch) ||
        rows.find(
          (r) =>
            r.sku?.toLowerCase() === q.toLowerCase() ||
            r.barcode?.toLowerCase() === q.toLowerCase(),
        )
      const candidate = exact || rows[0]
      if (!candidate) {
        setHits(rows)
        setSearchOpen(true)
        return
      }
      if (open === 'transfer' && availIn(candidate.byWarehouse, sourceWhId, candidate.available) <= 0) {
        setHits(rows)
        setSearchOpen(true)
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
      if (!lines.length) throw new Error('Ajoutez au moins un produit')
      if (open === 'transfer') {
        if (!fromId || !toId || fromId === toId) throw new Error('Choisissez deux entrepôts différents')
        if (hasQtyError) throw new Error('Quantité supérieure au stock source')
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
        const parsed = lines.map((l) => ({
          variantId: l.variantId,
          qty: Math.max(1, Math.trunc(l.qty)),
        }))
        await receiveStock(token, {
          lines: parsed,
          reason: reason || undefined,
          warehouseId: fromId || undefined,
        })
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
        if (!parsed.length) throw new Error('Aucune modification de quantité')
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
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null

  if (open === 'csv') {
    return (
      <ModalShell
        title="Import CSV stock"
        subtitle="Colonnes SKU, qty[, warehouse] (code ou nom)."
        onClose={onClose}
        busy={busy}
        error={error}
        lockedReason={lockedReason}
        onSubmit={() => void submit()}
      >
        {warehouses.length ? (
          <label className="mt-3 block text-[12px]">
            <span className="text-neutral-500">Entrepôt</span>
            <select
              className="mt-1 h-9 w-full rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                  {w.isDefault ? ' (défaut)' : ''}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <textarea
          className="mt-3 h-40 w-full rounded-lg border border-neutral-200 bg-[#fafafa] p-2 font-mono text-[12px] outline-none focus:border-neutral-300 dark:border-white/10 dark:bg-white/[0.04]"
          value={csv}
          onChange={(e) => setCsv(e.target.value)}
        />
        <input
          className="mt-3 h-9 w-full rounded-lg border border-neutral-200 bg-white px-3 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
          placeholder="Note (optionnel)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </ModalShell>
    )
  }

  const copy =
    open === 'receive'
      ? {
          title: 'Réception de stock',
          subtitle: 'Ajoutez les produits reçus et leurs quantités.',
          noteHint: 'Ajouter une note (fournisseur, n° bon de livraison)',
          notePlaceholder: 'Fournisseur, n° bon de livraison…',
          primary: (n: number) => `Réceptionner ${n} unité${n !== 1 ? 's' : ''}`,
        }
      : open === 'transfer'
        ? {
            title: 'Transfert de stock',
            subtitle: 'Déplacez des produits d’un entrepôt à un autre.',
            noteHint: 'Ajouter une note',
            notePlaceholder: 'Motif du transfert…',
            primary: (n: number) => `Transférer ${n} unité${n !== 1 ? 's' : ''}`,
          }
        : {
            title: 'Ajustement de stock',
            subtitle: 'Corrigez les quantités et indiquez le motif.',
            noteHint: 'Ajouter une note',
            notePlaceholder: 'Détail…',
            primary: () => 'Valider l’ajustement',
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
        className="flex w-full flex-col gap-0 overflow-hidden bg-white p-0 sm:max-w-[520px] dark:bg-[#1a1a1a]"
      >
        <SheetHeader className="shrink-0 border-b border-neutral-100 px-5 pb-4 pe-14 pt-5 dark:border-white/[0.08]">
          <SheetTitle className="text-[16px] font-semibold text-neutral-900 dark:text-neutral-100">
            {copy.title}
          </SheetTitle>
          <SheetDescription className="text-[13px] text-neutral-500">{copy.subtitle}</SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {lockedReason ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
              {lockedReason}
            </p>
          ) : null}

          {open === 'adjust' ? (
            <label className="block text-[12px]">
              <span className="font-medium text-neutral-600 dark:text-neutral-300">Motif</span>
              <select
                className="mt-1 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
              >
                {ADJUST_REASONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {open === 'transfer' ? (
            <div className="flex items-end gap-2">
              <label className="min-w-0 flex-1 text-[12px]">
                <span className="font-medium text-neutral-600 dark:text-neutral-300">De</span>
                <select
                  className="mt-1 h-10 w-full rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
                  value={fromId}
                  onChange={(e) => {
                    const next = e.target.value
                    setFromId(next)
                    if (next === toId) {
                      setToId(warehouses.find((w) => w.id !== next)?.id || '')
                    }
                  }}
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className={cn(btnSecondary, 'mb-0 size-10 shrink-0 p-0')}
                title="Inverser"
                onClick={swapWarehouses}
                disabled={warehouses.length < 2}
              >
                <ArrowLeftRight className="size-4" />
              </button>
              <label className="min-w-0 flex-1 text-[12px]">
                <span className="font-medium text-neutral-600 dark:text-neutral-300">Vers</span>
                <select
                  className="mt-1 h-10 w-full rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id} disabled={w.id === fromId}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}

          {showWhSelect ? (
            <label className="block text-[12px]">
              <span className="font-medium text-neutral-600 dark:text-neutral-300">Entrepôt</span>
              <select
                className="mt-1 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                    {w.isDefault ? ' (défaut)' : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <div className="relative">
            <input
              ref={searchRef}
              className="h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-[13px] outline-none placeholder:text-neutral-400 focus:border-neutral-400 dark:border-white/10 dark:bg-white/[0.04]"
              placeholder="Ajouter un produit…"
              value={search}
              onChange={(e) => runSearch(e.target.value)}
              onKeyDown={(e) => void onSearchKeyDown(e)}
              onFocus={() => {
                if (hits.length) setSearchOpen(true)
              }}
              onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
              disabled={Boolean(lockedReason)}
            />
            {searchOpen && hits.length ? (
              <ul className="absolute inset-x-0 top-[calc(100%+4px)] z-20 max-h-64 overflow-auto rounded-xl border border-neutral-200 bg-white shadow-lg dark:border-white/10 dark:bg-[#242424]">
                {hits.map((h) => {
                  const sub = variantSubtitle(h.title)
                  const srcAvail = availIn(h.byWarehouse, sourceWhId, h.available)
                  const disabled = open === 'transfer' && srcAvail <= 0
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
                          <p className="truncate text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
                            {h.product.title}
                            {sub ? (
                              <span className="font-normal text-neutral-500"> · {sub}</span>
                            ) : null}
                          </p>
                          <p className="truncate text-[11px] text-neutral-500">
                            {h.sku ? `SKU ${h.sku}` : 'Sans SKU'}
                            {' · '}
                            Dispo {srcAvail}
                            {disabled ? ' · indisponible ici' : ''}
                          </p>
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : null}
          </div>

          <ul className="space-y-2">
            {lines.map((line) => {
              const sub = variantSubtitle(line.variantTitle)
              const over = open === 'transfer' && line.qty > line.sourceAvailable
              return (
                <li
                  key={line.variantId}
                  className="flex items-start gap-3 rounded-xl border border-neutral-200 p-3 dark:border-white/10"
                >
                  <Thumb src={line.imageUrl} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
                          {line.productTitle}
                          {sub ? (
                            <span className="font-normal text-neutral-500"> · {sub}</span>
                          ) : null}
                        </p>
                        {line.sku ? (
                          <p className="text-[11px] text-neutral-500">SKU {line.sku}</p>
                        ) : null}
                        <p className="mt-1 text-[12px] text-neutral-600 dark:text-neutral-400">
                          {open === 'transfer' ? (
                            <span className="tabular-nums">
                              {fromWh?.name ?? 'Source'} {line.sourceAvailable} →{' '}
                              {Math.max(0, line.sourceAvailable - line.qty)}
                              {' · '}
                              {toWh?.name ?? 'Destination'} {line.destAvailable} →{' '}
                              {line.destAvailable + line.qty}
                            </span>
                          ) : open === 'adjust' ? (
                            <span className="tabular-nums">
                              Nouvelle quantité : {line.sourceAvailable} → {line.qty}
                            </span>
                          ) : (
                            <span className="tabular-nums">
                              Stock actuel : {line.sourceAvailable} →{' '}
                              {line.sourceAvailable + line.qty}
                            </span>
                          )}
                        </p>
                        {over ? (
                          <p className="mt-0.5 text-[11px] font-medium text-red-600">
                            Max {line.sourceAvailable} dans l’entrepôt source
                          </p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-white/10"
                        aria-label="Retirer"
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
                              if (open === 'adjust') {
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
                          'h-8 w-16 rounded-lg border bg-white text-center text-[13px] tabular-nums outline-none dark:bg-white/[0.04]',
                          over
                            ? 'border-red-400 dark:border-red-500'
                            : 'border-neutral-200 dark:border-white/10',
                        )}
                        value={line.qty}
                        onChange={(e) => {
                          const n = Math.trunc(Number(e.target.value))
                          if (!Number.isFinite(n)) return
                          setLines((prev) =>
                            prev.map((l) => {
                              if (l.variantId !== line.variantId) return l
                              if (open === 'adjust') return { ...l, qty: Math.max(0, n) }
                              if (open === 'transfer') {
                                return { ...l, qty: Math.max(1, n) }
                              }
                              return { ...l, qty: Math.max(1, n) }
                            }),
                          )
                        }}
                      />
                      <button
                        type="button"
                        className={cn(btnSecondary, 'size-8 p-0')}
                        onClick={() =>
                          setLines((prev) =>
                            prev.map((l) => {
                              if (l.variantId !== line.variantId) return l
                              if (open === 'transfer') {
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
                      {open === 'adjust' ? (
                        <span className="ms-1 text-[11px] text-neutral-500">nouvelle qté</span>
                      ) : null}
                    </div>
                  </div>
                </li>
              )
            })}
            {!lines.length ? (
              <li className="rounded-xl border border-dashed border-neutral-200 px-3 py-8 text-center text-[13px] text-neutral-500 dark:border-white/10">
                Recherchez un produit ou scannez un code-barres.
              </li>
            ) : null}
          </ul>

          {noteOpen ? (
            <input
              className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
              placeholder={copy.notePlaceholder}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              autoFocus
            />
          ) : open !== 'adjust' ? (
            <button
              type="button"
              className="text-[12px] font-medium text-neutral-600 underline-offset-2 hover:underline dark:text-neutral-300"
              onClick={() => setNoteOpen(true)}
            >
              {copy.noteHint}
            </button>
          ) : null}

          {error ? <p className="text-[12px] text-red-600">{error}</p> : null}
        </div>

        <SheetFooter className="shrink-0 border-t border-neutral-100 bg-white px-5 py-4 dark:border-white/[0.08] dark:bg-[#1a1a1a]">
          <div className="flex w-full flex-col gap-3">
            <p className="text-[12px] text-neutral-500">
              <span className="font-semibold tabular-nums text-neutral-800 dark:text-neutral-200">
                {totals.units}
              </span>{' '}
              unité{totals.units !== 1 ? 's' : ''} ·{' '}
              <span className="font-semibold tabular-nums text-neutral-800 dark:text-neutral-200">
                {totals.products}
              </span>{' '}
              produit{totals.products !== 1 ? 's' : ''}
            </p>
            <div className="flex gap-2">
              <button type="button" className={cn(btnSecondary, 'flex-1')} onClick={onClose} disabled={busy}>
                Annuler
              </button>
              <button
                type="button"
                className={cn(btnPrimary, 'flex-[1.4]')}
                onClick={() => void submit()}
                disabled={
                  busy ||
                  Boolean(lockedReason) ||
                  !lines.length ||
                  hasQtyError ||
                  (open === 'transfer' && (!fromId || !toId || fromId === toId))
                }
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                {copy.primary(totals.units)}
              </button>
            </div>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function Thumb({ src }: { src: string | null | undefined }) {
  if (src) {
    return <img src={src} alt="" className="size-11 shrink-0 rounded-lg object-cover" />
  }
  return (
    <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-[11px] text-neutral-400 dark:bg-white/10">
      —
    </span>
  )
}

function ModalShell({
  title,
  subtitle,
  children,
  onClose,
  onSubmit,
  busy,
  error,
  lockedReason,
}: {
  title: string
  subtitle: string
  children: React.ReactNode
  onClose: () => void
  onSubmit: () => void
  busy: boolean
  error: string | null
  lockedReason?: string | null
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-lg rounded-xl border border-neutral-200 bg-white p-4 shadow-lg dark:border-white/10 dark:bg-[#1f1f1f]">
        <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100">{title}</h2>
        <p className="mt-1 text-[12px] text-neutral-500">{subtitle}</p>
        {lockedReason ? (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
            {lockedReason}
          </p>
        ) : null}
        {children}
        {error ? <p className="mt-2 text-[12px] text-red-600">{error}</p> : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={btnSecondary} onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button
            type="button"
            className={btnPrimary}
            onClick={onSubmit}
            disabled={busy || Boolean(lockedReason)}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Valider
          </button>
        </div>
      </div>
    </div>
  )
}

export function StockSuccessToast({
  message,
  onDismiss,
}: {
  message: string
  onDismiss: () => void
}) {
  useEffect(() => {
    const t = window.setTimeout(onDismiss, 6000)
    return () => window.clearTimeout(t)
  }, [onDismiss])
  return (
    <div className="fixed bottom-4 end-4 z-[60] flex max-w-sm items-center gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 shadow-lg dark:border-emerald-900/40 dark:bg-[#1f1f1f]">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">{message}</p>
        <Link
          to="/app/products/movements"
          className="text-[12px] font-medium text-[var(--brand-orange)] underline-offset-2 hover:underline"
          onClick={onDismiss}
        >
          Voir les mouvements
        </Link>
      </div>
      <button type="button" className="text-neutral-400 hover:text-neutral-700" onClick={onDismiss}>
        <X className="size-4" />
      </button>
    </div>
  )
}

/** @deprecated use StockSuccessToast */
export function StockReceiveToast(props: { onDismiss: () => void }) {
  return <StockSuccessToast message="Stock réceptionné" onDismiss={props.onDismiss} />
}
