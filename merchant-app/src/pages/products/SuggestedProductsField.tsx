import { useEffect, useMemo, useState } from 'react'
import { Package, X } from 'lucide-react'

import { patchProduct } from '@/lib/inventory-api'
import type { MessageKey } from '@/lib/i18n'
import { SearchResults } from '@/components/ui/search-results'
import { useVariantSearch } from '@/lib/use-variant-search'
import { cn } from '@/lib/utils'

export type SuggestedProduct = { id: string; title: string; imageUrl: string | null }

const MAX_SUGGESTED = 3

/**
 * « Produits suggérés »: up to 3 products the confirmation agent is offered as cross-sell in « + Ajouter ».
 * Saves on every change; empty = the workspace's top sellers are suggested instead.
 */
export function SuggestedProductsField({
  token,
  productId,
  canManage,
  initial,
  t,
  onChanged,
  onError,
}: {
  token: string | null
  productId: string
  canManage: boolean
  initial: SuggestedProduct[]
  t: (key: MessageKey, params?: Record<string, string | number>) => string
  onChanged?: () => void
  onError?: (message: string) => void
}) {
  const [items, setItems] = useState<SuggestedProduct[]>(initial)
  const [query, setQuery] = useState('')
  const q = query.trim()
  const full = items.length >= MAX_SUGGESTED

  const search = useVariantSearch({
    token,
    query,
    minLength: 2,
    enabled: Boolean(token && q.length >= 2 && !full),
  })

  const hits = useMemo(() => {
    const taken = new Set([productId, ...items.map((i) => i.id)])
    const byProduct = new Map<string, SuggestedProduct>()
    for (const hit of search.items) {
      if (taken.has(hit.product.id) || byProduct.has(hit.product.id)) continue
      byProduct.set(hit.product.id, {
        id: hit.product.id,
        title: hit.product.title,
        imageUrl: hit.product.imageUrl ?? hit.imageUrl ?? null,
      })
    }
    return [...byProduct.values()].slice(0, 6)
  }, [search.items, productId, items])

  const panelOpen = canManage && !full && q.length >= 2

  // The product card reloads (another product opened): follow the server's list.
  const initialKey = initial.map((i) => i.id).join(',')
  useEffect(() => setItems(initial), [productId, initialKey]) // eslint-disable-line react-hooks/exhaustive-deps

  function save(next: SuggestedProduct[]) {
    if (!token) return
    const prev = items
    setItems(next)
    setQuery('')
    void patchProduct(token, productId, { suggestedProductIds: next.map((i) => i.id) })
      .then(() => onChanged?.())
      .catch((err: Error) => {
        setItems(prev)
        onError?.(err.message)
      })
  }

  return (
    <div data-testid="suggested-products">
      <span className="text-body-sm text-neutral-600 dark:text-neutral-300">{t('confirmationQueue.suggest.title')}</span>
      <p className="mt-0.5 text-body-xs text-neutral-500">{t('confirmationQueue.suggest.hint')}</p>
      {items.length ? (
        <ul className="mt-1.5 space-y-1.5">
          {items.map((p) => (
            <li key={p.id} className="flex h-10 items-center gap-2.5 rounded-lg border border-neutral-200 px-2 dark:border-white/10">
              <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-100 dark:bg-white/10">
                {p.imageUrl ? <img src={p.imageUrl} alt="" className="size-full object-cover" /> : <Package className="size-3.5 text-neutral-400" />}
              </span>
              <span className="min-w-0 flex-1 truncate text-heading-md" dir="auto">
                {p.title}
              </span>
              {canManage ? (
                <button
                  type="button"
                  aria-label={`${t('confirmationQueue.suggest.remove')} ${p.title}`}
                  onClick={() => save(items.filter((i) => i.id !== p.id))}
                  className="flex size-7 shrink-0 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-white/10"
                >
                  <X className="size-4" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canManage ? (
        <div className="relative mt-1.5">
          <input
            type="search"
            name="app-search"
            autoComplete="off"
            value={query}
            disabled={full}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={full ? t('confirmationQueue.suggest.max') : t('confirmationQueue.suggest.search')}
            aria-label={t('confirmationQueue.suggest.search')}
            className={cn(
              'h-9 w-full rounded-lg border border-neutral-200 px-3 text-body-md outline-none focus:border-neutral-300 dark:border-white/10 dark:bg-white/[0.04]',
              full && 'cursor-not-allowed bg-neutral-50 text-neutral-400',
            )}
          />
          {panelOpen ? (
            <div className="mt-1 overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-sm dark:border-white/10 dark:bg-neutral-900">
              <SearchResults
                query={query}
                isPending={search.isPending}
                isFetching={search.isFetching}
                isFetched={search.isFetched}
                itemCount={hits.length}
                isError={search.isError}
                onRetry={() => void search.refetch()}
                emptyLabel={t('confirmationQueue.suggest.none')}
                rowKind="product"
              >
                {hits.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      onClick={() => save([...items, h])}
                      className="flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-start text-body-md hover:bg-neutral-100 dark:hover:bg-white/10"
                    >
                      <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded bg-neutral-100 dark:bg-white/10">
                        {h.imageUrl ? <img src={h.imageUrl} alt="" className="size-full object-cover" /> : <Package className="size-3.5 text-neutral-400" />}
                      </span>
                      <span className="min-w-0 flex-1 truncate" dir="auto">
                        {h.title}
                      </span>
                    </button>
                  </li>
                ))}
              </SearchResults>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}