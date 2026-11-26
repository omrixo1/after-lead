import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Package } from 'lucide-react'
import { Skeleton } from '@afterlead/ui'
import type { ComputedOffer } from '@afterlead/shared'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { searchVariants, type VariantSearchHit } from '@/lib/inventory-api'
import { isDefaultVariantTitle } from '@/lib/variant-display'
import type { MessageKey } from '@/lib/i18n'
import { useOfferAvailability } from '@/lib/use-offer-availability'
import { useVariantOffers } from '@/lib/use-variant-offers'
import { cn } from '@/lib/utils'

import { offerChoices, unitsLabel } from './LineOfferControl'

type T = (key: MessageKey, params?: Record<string, string | number>) => string

/** What the agent picked: one product with one of its offers. */
export type AddProductPick = {
  variantId: string
  productId: string | null
  title: string
  variantTitle: string | null
  imageUrl: string | null
  /** Catalog unit price (the offer price is computed from it). */
  unitPrice: number
  units: number
  discountPct: number
  /** The product already had a line in the order. */
  upsell: boolean
}

type ChipView = { offer: ComputedOffer; disabled: boolean; free: number | null; bagReady: boolean }

type Row = {
  key: string
  variantId: string
  productId: string | null
  title: string
  variantTitle: string | null
  subtitle: string | null
  imageUrl: string | null
  unitPrice: number
  upsell: boolean
}

/** Products of the current order, offered first (empty search). */
export type OrderProduct = {
  variantId: string
  productId: string | null
  title: string
  variantTitle: string | null
  imageUrl: string | null
  unitPrice: number
  /** Units of this product already in the order (they count against the free stock). */
  unitsInOrder: number
}

function rowFromHit(hit: VariantSearchHit, upsell: boolean): Row {
  const variantTitle = hit.title && !isDefaultVariantTitle(hit.title) ? hit.title : null
  return {
    key: hit.id,
    variantId: hit.id,
    productId: hit.product.id,
    title: hit.product.title,
    variantTitle,
    subtitle: hit.sku ?? null,
    imageUrl: hit.imageUrl ?? hit.product.imageUrl ?? null,
    unitPrice: hit.price ?? 0,
    upsell,
  }
}

/**
 * « + Ajouter »: the single entry point to add a product to the order. Search on top; with an empty field the products
 * already in the order come first (« Upsell »). Every result shows its offers as chips: one click adds the line and closes.
 * Keyboard: ↑/↓ move between offers, Enter adds, Esc closes. Its state (open, search text) lives here so a refresh of the
 * order behind it never resets it.
 */
export function AddProductPopover({
  token,
  currency,
  formatMoney,
  t,
  open,
  onOpenChange,
  orderProducts,
  onPick,
  trigger,
}: {
  token: string | null
  currency: string
  formatMoney: (n: number, currency: string) => string
  t: T
  open: boolean
  onOpenChange: (open: boolean) => void
  orderProducts: OrderProduct[]
  onPick: (pick: AddProductPick) => void
  trigger: ReactNode
}) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<VariantSearchHit[]>([])
  /** Query whose results are on screen: « no result » only shows once the search of the current text has finished. */
  const [searchedFor, setSearchedFor] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement | null>(null)
  const q = query.trim()
  const searchMode = q.length >= 2

  // Debounced search; the previous results stay on screen until the new ones arrive (no flicker).
  useEffect(() => {
    if (!token || !open || !searchMode) {
      if (!searchMode) {
        setHits([])
        setSearchedFor('')
      }
      return
    }
    let cancelled = false
    const id = window.setTimeout(() => {
      void searchVariants(token, q)
        .then((res) => {
          if (!cancelled) setHits(res.slice(0, 8))
        })
        .catch(() => {
          if (!cancelled) setHits([])
        })
        .finally(() => {
          if (!cancelled) setSearchedFor(q)
        })
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(id)
    }
  }, [token, open, q, searchMode])

  const inOrder = useMemo(() => new Set(orderProducts.map((p) => p.variantId)), [orderProducts])
  const rows: Row[] = useMemo(() => {
    if (searchMode) return hits.map((h) => rowFromHit(h, inOrder.has(h.id)))
    return orderProducts.map((p) => ({
      key: p.variantId,
      variantId: p.variantId,
      productId: p.productId,
      title: p.title,
      variantTitle: p.variantTitle,
      subtitle: null,
      imageUrl: p.imageUrl,
      unitPrice: p.unitPrice,
      upsell: true,
    }))
  }, [searchMode, hits, orderProducts, inOrder])

  const variantIds = rows.map((r) => r.variantId)
  const offers = useVariantOffers(open ? token : null, variantIds)
  const stock = useOfferAvailability(token, variantIds, open)
  // Chips only appear once both answers are in: a chip never shows enabled and then greys out.
  const ready = !offers.isLoading && !stock.isLoading
  const unitsInOrder = useMemo(() => new Map(orderProducts.map((p) => [p.variantId, p.unitsInOrder])), [orderProducts])
  /** Offers configured for the product (its pack formats / overrides); a product without any gets one « 1 unité » chip. */
  const chipsOf = (row: Row): ChipView[] => {
    const avail = stock.availabilityOf(row.variantId)
    const free = avail?.tracked && avail.available != null ? Math.max(0, avail.available - (unitsInOrder.get(row.variantId) ?? 0)) : null
    return offerChoices(offers.offersOf(row.variantId), row.unitPrice).map((offer) => ({
      offer,
      /** Not enough free stock for this many units. */
      disabled: free != null && free < offer.units,
      free,
      /** A ready bag « Pack ×N » of exactly this size exists: ships faster. */
      bagReady: Boolean(avail?.readyBags.includes(offer.units)),
    }))
  }
  // Every offer chip of every row, in reading order: the keyboard walks this list (disabled chips are skipped).
  const flat = ready ? rows.flatMap((row) => chipsOf(row).map((chip) => ({ row, ...chip }))) : []
  const rowKeys = rows.map((r) => r.key).join('|')
  const firstEnabled = Math.max(0, flat.findIndex((c) => !c.disabled))

  useEffect(() => {
    setActive(firstEnabled)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowKeys, open, ready])
  useEffect(() => {
    if (!open) {
      setQuery('')
      setHits([])
    }
  }, [open])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  function pick(i: number) {
    const item = flat[i]
    if (!item || item.disabled) return
    const { row, offer } = item
    onOpenChange(false)
    onPick({
      variantId: row.variantId,
      productId: row.productId,
      title: row.title,
      variantTitle: row.variantTitle,
      imageUrl: row.imageUrl,
      unitPrice: offers.offersOf(row.variantId)?.unitPrice || row.unitPrice,
      units: offer.units,
      discountPct: offer.discountPct,
      upsell: row.upsell,
    })
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const el = e.currentTarget
    /** Next enabled chip in a direction (stays put at the ends). */
    const step = (from: number, dir: 1 | -1) => {
      for (let i = from + dir; i >= 0 && i < flat.length; i += dir) if (!flat[i]!.disabled) return i
      return from
    }
    if (e.key === 'ArrowDown' || (e.key === 'ArrowRight' && el.selectionStart === el.value.length)) {
      e.preventDefault()
      setActive((i) => step(i, 1))
    } else if (e.key === 'ArrowUp' || (e.key === 'ArrowLeft' && el.selectionStart === 0)) {
      e.preventDefault()
      setActive((i) => step(i, -1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      pick(active)
    }
  }

  // Index of each row's first chip in the flat keyboard list.
  const rowStarts = rows.reduce<number[]>((acc, _row, idx) => {
    acc.push(idx === 0 ? 0 : acc[idx - 1] + chipsOf(rows[idx - 1]).length)
    return acc
  }, [])
  const loading = searchMode && searchedFor !== q && hits.length === 0
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-[min(460px,92vw)] gap-0 p-2" data-testid="add-product-popover">
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="add-product-list"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t('confirmationQueue.add.searchPh')}
          aria-label={t('confirmationQueue.add.searchPh')}
          className="h-10 w-full rounded-lg border border-neutral-200 px-3 text-[13px] outline-none focus:border-neutral-400 dark:border-white/10 dark:bg-white/[0.04]"
        />
        <div className="mt-1.5 max-h-[min(55vh,380px)] min-h-[3rem] overflow-y-auto">
          {!searchMode && rows.length > 0 ? (
            <p className="px-1.5 pb-1 pt-0.5 text-[11px] font-medium uppercase tracking-[0.06em] text-neutral-500">
              {t('confirmationQueue.add.upsell')}
            </p>
          ) : null}
          {loading ? (
            <div className="space-y-2 p-1.5" aria-busy>
              <Skeleton className="h-12 w-full rounded-lg" />
              <Skeleton className="h-12 w-full rounded-lg" />
            </div>
          ) : rows.length === 0 ? (
            <p className="px-1.5 py-3 text-[13px] text-neutral-500">
              {searchMode ? t('confirmationQueue.add.none') : t('confirmationQueue.add.hint')}
            </p>
          ) : (
            <ul id="add-product-list" ref={listRef} role="listbox" className="divide-y divide-neutral-100 dark:divide-white/[0.06]">
              {rows.map((row, rowIdx) => (
                <li key={row.key} className="flex items-center gap-2.5 px-1.5 py-2">
                  <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-100 dark:bg-white/10">
                    {row.imageUrl ? <img src={row.imageUrl} alt="" className="size-full object-cover" /> : <Package className="size-4 text-neutral-400" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium" dir="auto">
                      {row.title}
                      {row.variantTitle && row.variantTitle.trim().toLowerCase() !== row.title.trim().toLowerCase() ? ` — ${row.variantTitle}` : ''}
                    </p>
                    {row.subtitle ? <p className="truncate text-[11px] text-neutral-500">{row.subtitle}</p> : null}
                    <div className="mt-1 flex flex-wrap gap-1.5" aria-busy={!ready}>
                      {!ready ? (
                        <Skeleton className="h-7 w-28 rounded-md" />
                      ) : (
                        chipsOf(row).map(({ offer, disabled, free, bagReady }, chipIdx) => {
                          const i = rowStarts[rowIdx] + chipIdx
                          const isActive = i === active && !disabled
                          const label = disabled
                            ? t('confirmationQueue.add.noStock', { count: free ?? 0 })
                            : bagReady
                              ? t('confirmationQueue.add.bagReady')
                              : undefined
                          return (
                            // The wrapper carries the tooltip: a disabled button fires no pointer events.
                            <span key={offer.units} title={label} className="inline-flex">
                              <button
                                type="button"
                                role="option"
                                aria-selected={isActive}
                                aria-disabled={disabled}
                                disabled={disabled}
                                data-testid="offer-chip"
                                data-active={isActive}
                                data-ready-bag={bagReady}
                                onMouseEnter={() => !disabled && setActive(i)}
                                onClick={() => pick(i)}
                                className={cn(
                                  'inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-[12px] font-medium tabular-nums transition-colors',
                                  disabled
                                    ? 'cursor-not-allowed border-neutral-200 bg-neutral-50 text-neutral-400 line-through decoration-neutral-300 dark:border-white/10 dark:bg-white/[0.02] dark:text-neutral-500'
                                    : isActive
                                      ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                                      : 'border-neutral-200 bg-white text-neutral-800 hover:border-neutral-400 dark:border-white/15 dark:bg-white/[0.04] dark:text-neutral-100',
                                )}
                              >
                                {bagReady && !disabled ? (
                                  <span data-testid="offer-chip-bag" aria-label={t('confirmationQueue.add.bagReady')} className="size-1.5 shrink-0 rounded-full bg-emerald-500" />
                                ) : null}
                                {unitsLabel(t, offer.units)} · {formatMoney(offer.price, currency)}
                                {offer.discountPct > 0 ? (
                                  <span className={cn('text-[11px] font-semibold', disabled ? 'text-neutral-400' : isActive ? 'text-emerald-300 dark:text-emerald-700' : 'text-emerald-700 dark:text-emerald-300')}>
                                    {t('offers.discountBadge', { pct: Number(offer.discountPct.toFixed(1)) })}
                                  </span>
                                ) : null}
                              </button>
                            </span>
                          )
                        })
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
