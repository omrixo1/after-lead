import { useEffect, useRef, useState } from 'react'
import { Package, X } from 'lucide-react'

import { patchProduct, searchVariants } from '@/lib/inventory-api'
import type { MessageKey } from '@/lib/i18n'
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
  const [hits, setHits] = useState<SuggestedProduct[]>([])
  const [searched, setSearched] = useState('')
  const seq = useRef(0)
  const q = query.trim()
  const full = items.length >= MAX_SUGGESTED

  // The product card reloads (another product opened): follow the server's list.
  const initialKey = initial.map((i) => i.id).join(',')
  useEffect(() => setItems(initial), [productId, initialKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!token || q.length < 2 || full) {
      setHits([])
      setSearched('')
      return
    }
    const run = ++seq.current
    const id = window.setTimeout(() => {
      void searchVariants(token, q)
        .then((res) => {
          if (run !== seq.current) return
          const taken = new Set([productId, ...items.map((i) => i.id)])
          const byProduct = new Map<string, SuggestedProduct>()
          for (const hit of res) {
            if (taken.has(hit.product.id) || byProduct.has(hit.product.id)) continue
            byProduct.set(hit.product.id, {
              id: hit.product.id,
              title: hit.product.title,
              imageUrl: hit.product.imageUrl ?? hit.imageUrl ?? null,
            })
          }
          setHits([...byProduct.values()].slice(0, 6))
        })
        .catch(() => run === seq.current && setHits([]))
        .finally(() => run === seq.current && setSearched(q))
    }, 250)
    return () => window.clearTimeout(id)
  }, [token, q, full, productId, items])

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
      <span className="text-[12px] font-medium text-neutral-600 dark:text-neutral-300">{t('confirmationQueue.suggest.title')}</span>
      <p className="mt-0.5 text-[11px] leading-snug text-neutral-500">{t('confirmationQueue.suggest.hint')}</p>
      {items.length ? (
        <ul className="mt-1.5 space-y-1.5">
          {items.map((p) => (
            <li key={p.id} className="flex h-10 items-center gap-2.5 rounded-lg border border-neutral-200 px-2 dark:border-white/10">
              <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-100 dark:bg-white/10">
                {p.imageUrl ? <img src={p.imageUrl} alt="" className="size-full object-cover" /> : <Package className="size-3.5 text-neutral-400" />}
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium" dir="auto">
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
            value={query}
            disabled={full}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={full ? t('confirmationQueue.suggest.max') : t('confirmationQueue.suggest.search')}
            aria-label={t('confirmationQueue.suggest.search')}
            className={cn(
              'h-9 w-full rounded-lg border border-neutral-200 px-3 text-[13px] outline-none focus:border-neutral-300 dark:border-white/10 dark:bg-white/[0.04]',
              full && 'cursor-not-allowed bg-neutral-50 text-neutral-400',
            )}
          />
          {hits.length || (searched === q && q.length >= 2 && !full) ? (
            <ul className="mt-1 rounded-lg border border-neutral-200 bg-white p-1 shadow-sm dark:border-white/10 dark:bg-neutral-900" role="listbox">
              {hits.length ? (
                hits.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      onClick={() => save([...items, h])}
                      className="flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-start text-[13px] hover:bg-neutral-100 dark:hover:bg-white/10"
                    >
                      <span className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded bg-neutral-100 dark:bg-white/10">
                        {h.imageUrl ? <img src={h.imageUrl} alt="" className="size-full object-cover" /> : <Package className="size-3.5 text-neutral-400" />}
                      </span>
                      <span className="min-w-0 flex-1 truncate" dir="auto">
                        {h.title}
                      </span>
                    </button>
                  </li>
                ))
              ) : (
                <li className="px-2 py-2 text-[13px] text-neutral-500">{t('confirmationQueue.suggest.none')}</li>
              )}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
