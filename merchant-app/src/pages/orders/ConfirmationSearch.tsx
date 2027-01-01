import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Search } from 'lucide-react'

import { Input } from '@/components/ui/input'
import {
  fetchConfirmationSearchCard,
  searchConfirmationOrders,
  type ConfirmationSearchHit,
} from '@/lib/confirmation-api'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { previewOrderStock } from '@/lib/inventory-api'
import { formatMoney } from '@/lib/money'
import { queryKeys } from '@/lib/query-keys'
import { shortDate } from '@/lib/tunis-day'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

function statusLabel(status: string, t: (key: MessageKey) => string): string {
  return (t(`workflow.status.${status}` as MessageKey) as string | undefined) ?? status
}

function historyLine(hit: ConfirmationSearchHit, t: (key: MessageKey, vars?: Record<string, string | number>) => string) {
  const orders = hit.history.orders === 1 ? t('confirmationQueue.history.ordersOne', { n: 1 }) : t('confirmationQueue.history.orders', { n: hit.history.orders })
  const delivered =
    hit.history.delivered === 1
      ? t('confirmationQueue.history.deliveredOne', { n: 1 })
      : t('confirmationQueue.history.delivered', { n: hit.history.delivered })
  const refused =
    hit.history.refused === 1
      ? t('confirmationQueue.history.refusedOne', { n: 1 })
      : t('confirmationQueue.history.refused', { n: hit.history.refused })
  return `${orders} · ${delivered} · ${refused}`
}

/** Session-header search. « / » focuses it. Results open as an inbound call. */
export function ConfirmationSearch({
  token,
  onPick,
}: {
  token: string
  onPick: (hit: ConfirmationSearchHit) => void
}) {
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const scope = useQueryScope()
  const inputRef = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [hits, setHits] = useState<ConfirmationSearchHit[]>([])
  const [busy, setBusy] = useState(false)
  const [active, setActive] = useState(0)
  const [box, setBox] = useState<{ top: number; left: number; width: number } | null>(null)

  const prefetchCard = (orderId: string) => {
    if (!scope) return
    void queryClient
      .prefetchQuery({
        queryKey: queryKeys.confirmation.searchCard(scope, orderId),
        queryFn: () => fetchConfirmationSearchCard(token, orderId),
        staleTime: 15_000,
      })
      .then(() => {
        const cached = queryClient.getQueryData<{ order: { lines?: Array<{ title: string; quantity: number; unitPrice: number; variantId?: string | null; mappingStatus?: 'MAPPED' | 'UNMAPPED' }>; shippingGov?: string | null } }>(
          queryKeys.confirmation.searchCard(scope, orderId),
        )
        const lines = cached?.order.lines ?? []
        if (!lines.length) return
        void previewOrderStock(
          token,
          lines.map((l) => ({
            title: l.title,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            variantId: l.variantId,
            mappingStatus: l.mappingStatus,
          })),
          { shippingGov: cached?.order.shippingGov ?? null },
        ).catch(() => undefined)
      })
      .catch(() => undefined)
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable) return
      e.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const query = q.trim()
    if (query.length < 2) {
      setHits([])
      setBusy(false)
      setActive(0)
      return
    }
    let cancelled = false
    const ac = new AbortController()
    setBusy(true)
    const id = window.setTimeout(() => {
      void searchConfirmationOrders(token, query, ac.signal)
        .then((res) => {
          if (!cancelled) {
            setHits(res.items)
            setActive(0)
          }
        })
        .catch(() => {
          if (!cancelled) setHits([])
        })
        .finally(() => {
          if (!cancelled) setBusy(false)
        })
    }, 200)
    return () => {
      cancelled = true
      ac.abort()
      window.clearTimeout(id)
    }
  }, [q, token])

  const showList = open && q.trim().length >= 2
  const highlighted = hits[active] ?? hits[0] ?? null

  useEffect(() => {
    if (!showList || !highlighted) return
    prefetchCard(highlighted.id)
    // Prefetch follows the highlighted row (hover / arrows).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showList, highlighted?.id, token, scope?.tenantId, scope?.userId])

  useEffect(() => {
    if (!showList || hits.length !== 1) return
    const id = window.setTimeout(() => prefetchCard(hits[0]!.id), 150)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showList, hits, token, scope?.tenantId, scope?.userId])

  useLayoutEffect(() => {
    if (!showList) {
      setBox(null)
      return
    }
    const update = () => {
      const el = inputRef.current
      if (!el) return
      const r = el.getBoundingClientRect()
      setBox({ top: r.bottom + 6, left: r.left, width: Math.max(r.width, 320) })
    }
    update()
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [showList])

  const pick = (hit: ConfirmationSearchHit) => {
    setOpen(false)
    setQ('')
    onPick(hit)
  }

  return (
    <div className="relative min-w-[220px] max-w-sm flex-1">
      <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-content-secondary" aria-hidden />
      <Input
        ref={inputRef}
        data-testid="confirmation-search"
        value={q}
        role="combobox"
        aria-expanded={showList}
        aria-autocomplete="list"
        aria-controls="confirmation-search-results"
        aria-activedescendant={showList && highlighted ? `confirmation-search-${highlighted.id}` : undefined}
        placeholder={t('confirmationQueue.search.placeholder')}
        className="h-8 ps-8"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            setOpen(false)
            return
          }
          if (!showList || hits.length === 0) return
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((i) => (i + 1) % hits.length)
            return
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((i) => (i - 1 + hits.length) % hits.length)
            return
          }
          if (e.key === 'Enter' && highlighted) {
            e.preventDefault()
            pick(highlighted)
          }
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
      />
      {showList && box
        ? createPortal(
            <div
              id="confirmation-search-results"
              role="listbox"
              data-testid="confirmation-search-results"
              className="fixed z-[80] max-h-80 overflow-y-auto rounded-xl border border-surface-border bg-card p-1 shadow-lg"
              style={{ top: box.top, left: box.left, width: box.width }}
            >
              {busy && hits.length === 0 ? (
                <p className="px-2.5 py-2 text-body-sm text-content-secondary">{t('confirmationQueue.search.searching')}</p>
              ) : hits.length === 0 ? (
                <p className="px-2.5 py-2 text-body-sm text-content-secondary">{t('confirmationQueue.search.empty')}</p>
              ) : (
                hits.map((hit, index) => (
                  <button
                    key={hit.id}
                    id={`confirmation-search-${hit.id}`}
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    className={cn(
                      'flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-start hover:bg-fill-hover',
                      index === active && 'bg-fill-hover',
                    )}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => pick(hit)}
                  >
                    <span className="flex min-w-0 items-baseline gap-2 text-body-sm">
                      <span className="font-semibold tabular-nums">{formatOrderRef(hit.externalNumber, hit.id)}</span>
                      <span className="min-w-0 truncate" dir="auto">
                        {hit.customerName || '—'}
                      </span>
                      <span className="ms-auto shrink-0 tabular-nums text-content-secondary" dir="ltr">
                        {hit.customerPhone}
                      </span>
                    </span>
                    <span className="flex min-w-0 items-baseline gap-2 text-body-xs text-content-secondary">
                      <span>{statusLabel(hit.status, t)}</span>
                      <span>{shortDate(hit.createdAt)}</span>
                      <span className="ms-auto tabular-nums">{formatMoney(hit.total, hit.currency)}</span>
                    </span>
                    <span className="text-body-xs text-content-secondary">{historyLine(hit, t)}</span>
                  </button>
                ))
              )}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
