import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Package } from 'lucide-react'
import { Skeleton } from '@afterlead/ui'
import type { ComputedOffer } from '@afterlead/shared'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SearchResults } from '@/components/ui/search-results'
import type { CatalogRow, CrossSellProduct, VariantAvailability, VariantOffers } from '@/lib/offers-api'
import { displayProductTitle } from '@/lib/variant-display'
import type { MessageKey } from '@/lib/i18n'
import { useOfferAvailability } from '@/lib/use-offer-availability'
import { useOfferCatalog } from '@/lib/use-offer-catalog'
import { useOfferSuggestions } from '@/lib/use-offer-suggestions'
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

type ChipView = { offer: ComputedOffer; disabled: boolean; free: number | null; bagReady: boolean; soldOut: boolean }

type Row = {
  key: string
  variantId: string
  productId: string | null
  title: string
  variantTitle: string | null
  subtitle: string | null
  imageUrl: string | null
  unitPrice: number
  /** The product already has a line in the order (upsell) or not (cross-sell). */
  upsell: boolean
  /** Where it is listed: the order's own products, a cross-sell suggestion, or the whole catalogue. */
  section: 'order' | 'suggestion' | 'catalog'
  /** Catalogue rows come with their own offers and stock (one request); the other sections ask for them. */
  offers?: VariantOffers | null
  availability?: VariantAvailability
  isBundle?: boolean
  kitComponentCount?: number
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

function rowFromCatalog(c: CatalogRow, upsell: boolean): Row {
  return {
    key: `c:${c.variantId}`,
    variantId: c.variantId,
    productId: c.productId,
    title: c.title,
    variantTitle: c.variantTitle,
    subtitle: c.sku,
    imageUrl: c.imageUrl,
    unitPrice: c.price,
    upsell,
    section: 'catalog',
    offers: c.offers,
    availability: c.availability,
    isBundle: c.isBundle,
    kitComponentCount: c.kitComponentCount,
  }
}

/** Case- and accent-insensitive text for searching names, variants and SKUs. */
function fold(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Every word typed must be found in the product name, variant or SKU. */
function matchesQuery(row: Row, words: string[]) {
  if (!words.length) return true
  const hay = fold(`${row.title} ${row.variantTitle ?? ''} ${row.subtitle ?? ''}`)
  return words.every((w) => hay.includes(w))
}

function rowFromSuggestion(p: CrossSellProduct): Row {
  return {
    key: `s:${p.variantId}`,
    variantId: p.variantId,
    productId: p.productId,
    title: p.title,
    variantTitle: p.variantTitle,
    subtitle: null,
    imageUrl: p.imageUrl,
    unitPrice: p.price,
    upsell: false,
    section: 'suggestion',
  }
}

/**
 * « + Ajouter »: the single entry point to add a product to the order. Search on top, then up to three sections, one
 * scrolling list: « Ce produit » (the order's products, upsell), « Suggestions » (cross-sell: the admin's picks, else the
 * top sellers) and « Tous les produits » (the whole active catalogue, in stock first, a row per variant).
 * Typing filters the three sections (name, variant, SKU; case and accents ignored).
 * Every row shows its offers as chips (a product without offers: one « 1 unité » chip; out of stock: « Rupture »):
 * one click adds the line and closes.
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
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement | null>(null)
  const words = useMemo(() => fold(query).split(/\s+/).filter(Boolean), [query])
  const searching = words.length > 0

  const inOrder = useMemo(() => new Set(orderProducts.map((p) => p.variantId)), [orderProducts])
  const orderRows: Row[] = useMemo(
    () =>
      orderProducts
        .map<Row>((p) => ({
          key: p.variantId,
          variantId: p.variantId,
          productId: p.productId,
          title: p.title,
          variantTitle: p.variantTitle,
          subtitle: null,
          imageUrl: p.imageUrl,
          unitPrice: p.unitPrice,
          upsell: true,
          section: 'order',
        }))
        .filter((r) => matchesQuery(r, words)),
    [orderProducts, words],
  )

  // Cross-sell: asked as soon as the popover opens (cached).
  const productIds = useMemo(() => orderProducts.map((p) => p.productId).filter((id): id is string => Boolean(id)), [orderProducts])
  const suggestions = useOfferSuggestions(token, productIds, open)
  const allSuggestionRows: Row[] = useMemo(
    () =>
      suggestions.items
        // Cross-sell only: a product already in the order is « Ce produit », never a suggestion.
        .filter((p) => !inOrder.has(p.variantId) && !(p.productId && productIds.includes(p.productId)))
        .map(rowFromSuggestion),
    [suggestions.items, inOrder, productIds],
  )
  const suggestionRows = useMemo(() => allSuggestionRows.filter((r) => matchesQuery(r, words)), [allSuggestionRows, words])

  // The whole catalogue, fetched once per opening and filtered here. What the sections above already list is not repeated.
  const catalog = useOfferCatalog(token, open)
  const catalogRows: Row[] = useMemo(() => {
    const listedAbove = new Set([
      ...orderProducts.map((p) => p.variantId),
      ...suggestions.items.map((p) => p.variantId),
    ])
    return catalog.items
      .filter((c) => !listedAbove.has(c.variantId))
      .map((c) => rowFromCatalog(c, false))
      .filter((r) => matchesQuery(r, words))
  }, [catalog.items, orderProducts, suggestions.items, words])

  const rows: Row[] = useMemo(() => [...orderRows, ...suggestionRows, ...catalogRows], [orderRows, suggestionRows, catalogRows])

  // Each section answers on its own: one arriving never makes another one's chips flash back to a skeleton.
  const offersMain = useVariantOffers(open ? token : null, orderRows.map((r) => r.variantId))
  const offersSug = useVariantOffers(open ? token : null, suggestionRows.map((r) => r.variantId))
  const stockMain = useOfferAvailability(token, orderRows.map((r) => r.variantId), open)
  const stockSug = useOfferAvailability(token, suggestionRows.map((r) => r.variantId), open)
  const readyMain = !offersMain.isLoading && !stockMain.isLoading
  const readySug = !offersSug.isLoading && !stockSug.isLoading
  const readyOf = (row: Row) => (row.section === 'catalog' ? true : row.section === 'suggestion' ? readySug : readyMain)
  const unitsInOrder = useMemo(() => new Map(orderProducts.map((p) => [p.variantId, p.unitsInOrder])), [orderProducts])
  const offersOf = (row: Row): VariantOffers | null | undefined =>
    row.section === 'catalog' ? row.offers : (row.section === 'suggestion' ? offersSug : offersMain).offersOf(row.variantId)
  const availOf = (row: Row): VariantAvailability | undefined =>
    row.section === 'catalog' ? row.availability : (row.section === 'suggestion' ? stockSug : stockMain).availabilityOf(row.variantId)
  /** Free units of a row (null = never blocked): the stock minus what the order already holds. */
  const freeOf = (row: Row): number | null => {
    const avail = availOf(row)
    return avail?.tracked && avail.available != null ? Math.max(0, avail.available - (unitsInOrder.get(row.variantId) ?? 0)) : null
  }

  /** Offers configured for the product (its pack formats / overrides); a product without any gets one « 1 unité » chip. */
  const chipsOf = (row: Row): ChipView[] => {
    const avail = availOf(row)
    const free = freeOf(row)
    const offers = offerChoices(offersOf(row), row.unitPrice)
    // Nothing left: one disabled « Rupture » chip instead of offers nobody can take.
    if (free === 0) return [{ offer: offers[0]!, disabled: true, free, bagReady: false, soldOut: true }]
    return offers.map((offer) => ({
      offer,
      /** Not enough free stock for this many units. */
      disabled: free != null && free < offer.units,
      free,
      /** A ready bag « Pack ×N » of exactly this size exists: ships faster. */
      bagReady: Boolean(avail?.readyBags.includes(offer.units)),
      soldOut: false,
    }))
  }
  // Every offer chip of every ready row, in reading order: the keyboard walks this list (disabled chips are skipped).
  const chipRows = rows.map((row) => ({ row, ready: readyOf(row), chips: readyOf(row) ? chipsOf(row) : [] }))
  const flat = chipRows.flatMap(({ row, chips }) => chips.map((chip) => ({ row, ...chip })))
  const rowStarts = chipRows.reduce<number[]>((acc, _r, idx) => {
    acc.push(idx === 0 ? 0 : acc[idx - 1]! + chipRows[idx - 1]!.chips.length)
    return acc
  }, [])
  const firstEnabled = Math.max(0, flat.findIndex((c) => !c.disabled))
  // The agent's selection only resets on a new search / opening; a section arriving later never moves it. If the chip it
  // points to disappeared or became disabled, the first enabled one takes over.
  const activeIdx = flat[active] && !flat[active]!.disabled ? active : firstEnabled

  useEffect(() => {
    setActive(0)
  }, [query, open])
  useEffect(() => {
    if (!open) setQuery('')
  }, [open])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIdx])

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
      unitPrice: offersOf(row)?.unitPrice || row.unitPrice,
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
      setActive(step(activeIdx, 1))
    } else if (e.key === 'ArrowUp' || (e.key === 'ArrowLeft' && el.selectionStart === 0)) {
      e.preventDefault()
      setActive(step(activeIdx, -1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      pick(activeIdx)
    }
  }

  const catalogLoading = catalog.isLoading
  const catalogFetching = catalog.isFetching
  const suggestionsLoading = suggestions.isLoading
  const suggestionsFetching = suggestions.isFetching
  const heading = (label: MessageKey) => (
    <li
      role="presentation"
      className="px-1.5 pb-1 pt-2 text-body-xs uppercase tracking-[0.06em] text-content-secondary first:pt-0.5"
    >
      {t(label)}
    </li>
  )
  const SECTION_TITLE: Record<Row['section'], MessageKey> = {
    order: 'confirmationQueue.add.thisProduct',
    suggestion: 'confirmationQueue.add.suggestions',
    catalog: 'confirmationQueue.add.allProducts',
  }
  /** Section title above the first row of each section. */
  const sectionHeading = (row: Row, idx: number) =>
    rows[idx - 1]?.section !== row.section ? heading(SECTION_TITLE[row.section]) : null
  const sectionSkeleton = (label: MessageKey, testId: string) => (
    <>
      {heading(label)}
      <li role="presentation" aria-busy data-testid={testId} className="space-y-2 px-1.5 py-1">
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="h-12 w-full rounded-lg" />
      </li>
    </>
  )
  const noRowsIdle = rows.length === 0 && !searching && !suggestionsLoading && !catalogLoading
  const searchStateBusy =
    searching && rows.length === 0 && (suggestionsFetching || suggestionsLoading || catalogFetching || catalogLoading)
  const searchStateSettled =
    searching && rows.length === 0 && !suggestionsFetching && !suggestionsLoading && !catalogFetching && !catalogLoading
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-[min(460px,92vw)] gap-0 p-2" data-testid="add-product-popover">
        <input
          type="search"
          name="app-search"
          autoComplete="off"
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="add-product-list"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t('confirmationQueue.add.searchPh')}
          aria-label={t('confirmationQueue.add.searchPh')}
          className="h-10 w-full rounded-lg border border-surface-border px-3 text-body-md outline-none focus:border-surface-border-strong dark:border-white/10 dark:bg-white/[0.04]"
        />
        <div className="mt-1.5 max-h-[min(55vh,380px)] min-h-[3rem] overflow-y-auto">
          {searchStateBusy || searchStateSettled ? (
            <SearchResults
              query={query}
              isPending={searchStateBusy}
              isFetching={searchStateBusy}
              isFetched={searchStateSettled}
              itemCount={0}
              rowKind="product"
            />
          ) : noRowsIdle ? (
            <p className="px-1.5 py-3 text-body-md text-content-secondary">{t('confirmationQueue.add.none')}</p>
          ) : (
            <ul id="add-product-list" ref={listRef} role="listbox">
              {rows.map((row, rowIdx) => {
                const free = freeOf(row)
                const rowHeading = sectionHeading(row, rowIdx)
                return (
                  <Fragment key={row.key}>
                    {rowHeading}
                    <li
                      data-testid="add-product-row"
                      className={cn(
                        'flex items-center gap-2.5 px-1.5 py-2',
                        // A hairline between rows of a section, none under a section title.
                        rowHeading == null && rowIdx > 0 && 'border-t border-surface-border-subtle',
                      )}
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-fill">
                        {row.imageUrl ? <img src={row.imageUrl} alt="" className="size-full object-cover" /> : <Package className="size-4 text-content-secondary" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-heading-md" dir="auto">
                          {displayProductTitle(row.title, row.variantTitle)}
                        </p>
                        {row.subtitle || free != null ? (
                          <p className="truncate text-body-xs text-content-secondary" data-testid="add-product-meta">
                            {[
                              row.subtitle,
                              row.isBundle && row.kitComponentCount
                                ? t('addProduct.kit', { n: row.kitComponentCount })
                                : null,
                              free != null ? t('confirmationQueue.add.available', { count: free }) : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        ) : null}
                        <div className="mt-1 flex flex-wrap gap-1.5" aria-busy={!chipRows[rowIdx]!.ready}>
                          {!chipRows[rowIdx]!.ready ? (
                            <Skeleton className="h-7 w-28 rounded-md" />
                          ) : (
                            chipRows[rowIdx]!.chips.map(({ offer, disabled, free: chipFree, bagReady, soldOut }, chipIdx) => {
                              const i = rowStarts[rowIdx]! + chipIdx
                              const isActive = i === activeIdx && !disabled
                              const label = disabled
                                ? soldOut
                                  ? t('confirmationQueue.add.available', { count: 0 })
                                  : t('confirmationQueue.add.noStock', { count: chipFree ?? 0 })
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
                                    data-sold-out={soldOut || undefined}
                                    onMouseEnter={() => !disabled && setActive(i)}
                                    onClick={() => pick(i)}
                                    className={cn(
                                      'inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-body-sm tabular-nums transition-colors',
                                      soldOut
                                        ? 'cursor-not-allowed border-surface-border bg-surface-secondary text-content-secondary dark:border-white/10'
                                        : disabled
                                          ? 'cursor-not-allowed border-surface-border bg-surface-secondary text-content-secondary line-through decoration-surface-border dark:border-white/10 dark:bg-white/[0.02] dark:text-content-secondary'
                                          : isActive
                                            ? 'border-inverse bg-inverse text-on-inverse'
                                            : 'border-surface-border bg-surface-2 text-content hover:border-surface-border-strong dark:border-white/15',
                                    )}
                                  >
                                    {bagReady && !disabled ? (
                                      <span data-testid="offer-chip-bag" aria-label={t('confirmationQueue.add.bagReady')} className="size-1.5 shrink-0 rounded-full bg-success-strong" />
                                    ) : null}
                                    {soldOut ? (
                                      t('confirmationQueue.add.soldOut')
                                    ) : (
                                      <>
                                        {unitsLabel(t, offer.units)} · {formatMoney(offer.price, currency)}
                                      </>
                                    )}
                                    {offer.discountPct > 0 && !soldOut ? (
                                      <span className={cn('text-body-xs', disabled ? 'text-content-secondary' : isActive ? 'text-success-strong' : 'text-success-strong')}>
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
                  </Fragment>
                )
              })}
              {suggestionsLoading && !searching ? sectionSkeleton('confirmationQueue.add.suggestions', 'suggestions-skeleton') : null}
              {catalogLoading && !searching ? sectionSkeleton('confirmationQueue.add.allProducts', 'catalog-skeleton') : null}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
