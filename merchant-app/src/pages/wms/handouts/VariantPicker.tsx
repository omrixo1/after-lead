import { useRef, useState } from 'react'
import { ScanBarcode } from 'lucide-react'
import { APP_SEARCH_INPUT_PROPS, Button, ImageThumb, Input } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { SearchResults } from '@/components/ui/search-results'
import { ModalFieldLabel } from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { searchVariants, type VariantSearchHit } from '@/lib/inventory-api'
import { useVariantSearch } from '@/lib/use-variant-search'
import { cn } from '@/lib/utils'

import { hitTitle } from './handout-utils'

/**
 * Scan (Enter on an exact SKU / barcode) or type to search a product.
 * Stock contexts only (handouts, pack templates): quantity offers have no stock of their own, never listed.
 */
export function VariantPicker({
  warehouseId,
  onPick,
  autoFocus,
  /** Inline list (dialogs): avoids clipping by ModalContent overflow-hidden. */
  inlineResults,
  /** Handouts: products with no shelf stock are greyed and cannot be picked. */
  blockOutOfStock,
  /** Overrides the default « Chercher un produit » label. */
  label,
  searchLabel,
  /** Hide the field label above the input (placeholder only). */
  hideLabel,
}: {
  warehouseId?: string | null
  onPick: (hit: VariantSearchHit) => void
  autoFocus?: boolean
  inlineResults?: boolean
  blockOutOfStock?: boolean
  label?: string
  searchLabel?: string
  hideLabel?: boolean
}) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const search = useVariantSearch({
    token,
    query: q,
    warehouseId,
    stockable: true,
    enabled: open || q.trim().length > 0,
  })

  const isOut = (h: VariantSearchHit) => Boolean(blockOutOfStock) && h.shelfStock != null && h.shelfStock <= 0
  const hits = search.items
  const showPanel = open && q.trim().length > 0

  function pick(h: VariantSearchHit) {
    if (isOut(h)) return
    onPick(h)
    setQ('')
    setOpen(false)
    inputRef.current?.focus()
  }

  async function onEnter() {
    const v = q.trim()
    if (!token || !v) return
    const rows = await searchVariants(token, v, warehouseId || undefined, { stockable: true }).catch(() => [])
    const lower = v.toLowerCase()
    const exact =
      rows.find((r) => r.exactMatch) ||
      rows.find((r) => r.sku?.toLowerCase() === lower || r.barcode?.toLowerCase() === lower)
    const target = exact ?? (rows.length === 1 ? rows[0] : undefined)
    if (target && !isOut(target)) pick(target)
    else setOpen(true)
  }

  const panelClass = inlineResults
    ? 'relative z-10 mt-1 max-h-72 overflow-y-auto rounded-lg border border-surface-border bg-popover p-1 shadow-lg'
    : 'absolute inset-x-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-lg border border-surface-border bg-popover p-1 shadow-lg'

  const fieldLabel = label ?? searchLabel ?? t('wmsHandout.open.search')
  const inputPlaceholder = searchLabel ?? label ?? t('wmsHandout.open.search')

  return (
    <div>
      {!hideLabel ? <ModalFieldLabel htmlFor="handout-variant-search">{fieldLabel}</ModalFieldLabel> : null}
      <div className="relative">
        <ScanBarcode className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          {...APP_SEARCH_INPUT_PROPS}
          id="handout-variant-search"
          ref={inputRef}
          className="ps-9"
          value={q}
          autoFocus={autoFocus}
          placeholder={inputPlaceholder}
          aria-label={inputPlaceholder}
          onChange={(e) => {
            setQ(e.target.value)
            setOpen(true)
          }}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onFocus={() => q.trim() && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void onEnter()
            }
            if (e.key === 'Escape') setOpen(false)
          }}
        />
        {showPanel ? (
          <div className={panelClass}>
            <SearchResults
              query={q}
              isPending={search.isPending}
              isFetching={search.isFetching}
              isFetched={search.isFetched}
              itemCount={hits.length}
              isError={search.isError}
              onRetry={() => void search.refetch()}
              emptyLabel={t('wmsHandout.open.noHit')}
              rowKind="product"
            >
              {hits.map((h) => {
                const out = isOut(h)
                const formats = (h.formats ?? []).map((n) => t('wmsHandout.plan.size', { n })).join(' · ')
                return (
                  <li key={h.id}>
                    <Button
                      variant="ghost"
                      className={cn('h-auto w-full justify-start gap-2 px-2 py-1.5 text-start', out && 'opacity-50')}
                      disabled={out}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pick(h)}
                    >
                      <ImageThumb src={h.imageUrl ?? h.product.imageUrl ?? undefined} name={hitTitle(h)} size={28} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{hitTitle(h)}</span>
                        {h.sku ? <span className="block truncate text-xs text-muted-foreground">{h.sku}</span> : null}
                        {formats ? (
                          <span className="block truncate text-xs text-muted-foreground">
                            {t('wmsHandout.search.formats', { list: formats })}
                          </span>
                        ) : null}
                      </span>
                      {h.shelfStock != null ? (
                        <span
                          className={cn(
                            'shrink-0 text-xs font-medium tabular-nums',
                            h.shelfStock > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-400',
                          )}
                        >
                          {h.shelfStock > 0
                            ? t('wmsHandout.search.stock', { n: h.shelfStock })
                            : t('wmsHandout.search.out')}
                        </span>
                      ) : null}
                    </Button>
                  </li>
                )
              })}
            </SearchResults>
          </div>
        ) : null}
      </div>
    </div>
  )
}
