import { Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const NAV_LINKS: { to: string; key: MessageKey; managersOnly?: boolean }[] = [
  { to: '/app/orders', key: 'nav.orders.list' },
  { to: '/app/orders/confirmation', key: 'nav.orders.confirmation' },
  { to: '/app/orders/supervision', key: 'nav.orders.supervision', managersOnly: true },
  { to: '/app/orders/returns', key: 'nav.orders.returns' },
  { to: '/app/orders/manifests', key: 'nav.orders.manifests' },
  { to: '/app/orders/lots', key: 'nav.orders.lots' },
  { to: '/app/products', key: 'nav.products.catalog' },
  { to: '/app/products/inventory', key: 'nav.products.inventory' },
  { to: '/app/products/movements', key: 'nav.products.movements' },
  { to: '/app/products/categories', key: 'nav.products.categories' },
  { to: '/app/products/stock-sync', key: 'nav.products.stockSync' },
  { to: '/app/products/catalog-sync', key: 'nav.products.catalogSync' },
  { to: '/app/products/locations', key: 'nav.warehouse.locations' },
  { to: '/app/products/approvisionnement/fournisseurs', key: 'nav.procurement.suppliers' },
  { to: '/app/products/approvisionnement/bons-de-commande', key: 'nav.procurement.purchaseOrders' },
  { to: '/app/products/approvisionnement/receptions', key: 'nav.procurement.receipts' },
  { to: '/app/wms/putaway', key: 'nav.wms.putaway' },
  { to: '/app/wms/pick', key: 'nav.wms.pick' },
  { to: '/app/wms/pack', key: 'nav.wms.pack' },
  { to: '/app/wms/labels', key: 'nav.wms.labels' },
  { to: '/app/settings', key: 'nav.settings' },
]

export function SidebarSearch({ collapsed }: { collapsed: boolean }) {
  const { t } = useI18n()
  const { user } = useAuth()
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const canSupervise = canManageApps(user)

  const links = useMemo(
    () => NAV_LINKS.filter((link) => !link.managersOnly || canSupervise),
    [canSupervise],
  )

  const needle = query.trim().toLowerCase()
  const hits = useMemo(() => {
    if (!needle) return links
    return links.filter((link) => t(link.key).toLowerCase().includes(needle))
  }, [needle, t, links])

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen(true)
        window.setTimeout(() => inputRef.current?.focus(), 0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!open) return
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    return () => document.removeEventListener('mousedown', onPointer)
  }, [open])

  useEffect(() => {
    setActive(0)
  }, [needle])

  function go(index: number) {
    const hit = hits[index]
    if (!hit) return
    navigate(hit.to)
    setQuery('')
    setOpen(false)
    inputRef.current?.blur()
  }

  function onSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((i) => Math.min(i + 1, Math.max(hits.length - 1, 0)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      go(active)
    } else if (e.key === 'Escape') {
      setOpen(false)
      setQuery('')
      inputRef.current?.blur()
    }
  }

  const results =
    open ? (
      <div
        role="listbox"
        className={cn(
          'z-50 max-h-[min(280px,40vh)] overflow-y-auto rounded-[10px] border border-white/10 bg-[#1c1c1c] p-1 shadow-[0_12px_32px_rgba(0,0,0,0.45)]',
          collapsed
            ? 'absolute start-full top-0 ms-2 w-[220px]'
            : 'absolute inset-x-[4px] top-full mt-1',
        )}
      >
        {collapsed ? (
          <div className="relative mb-1 px-1 pt-1">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-[#8a8a8a]"
              aria-hidden
            />
            <input
              ref={inputRef}
              type="search"
              value={query}
              autoComplete="off"
              aria-label={t('nav.search')}
              placeholder={`${t('nav.search')}…`}
              className="h-[32px] w-full rounded-[8px] border border-white/10 bg-white/5 pe-2 ps-9 text-[13px] text-[#e3e3e3] outline-none placeholder:text-[#8a8a8a] focus:border-white/20 focus:bg-white/10"
              onChange={(e) => {
                setQuery(e.target.value)
                setOpen(true)
              }}
              onKeyDown={onSearchKeyDown}
            />
          </div>
        ) : null}
        {hits.length > 0 ? (
          hits.map((link, index) => (
            <button
              key={link.to}
              type="button"
              role="option"
              aria-selected={index === active}
              className={cn(
                'flex w-full rounded-[8px] px-[10px] py-[8px] text-start text-[13px] leading-[20px] font-[450] text-[#e3e3e3]',
                index === active ? 'bg-[#303030] text-white' : 'hover:bg-white/10',
              )}
              onMouseEnter={() => setActive(index)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(index)}
            >
              {t(link.key)}
            </button>
          ))
        ) : (
          <div className="px-3 py-4 text-center text-[13px] text-[#8a8a8a]">{t('nav.searchEmpty')}</div>
        )}
      </div>
    ) : null

  if (collapsed) {
    return (
      <div ref={rootRef} className="relative mb-[8px] flex shrink-0 justify-center">
        <button
          type="button"
          aria-label={t('nav.search')}
          aria-expanded={open}
          onClick={() => {
            setOpen((v) => !v)
            window.setTimeout(() => inputRef.current?.focus(), 0)
          }}
          className={cn(
            'flex size-[32px] items-center justify-center rounded-[8px] text-[#e3e3e3] transition-colors hover:bg-white/10 hover:text-white',
            open && 'bg-white/10 text-white',
          )}
        >
          <Search className="size-4" />
        </button>
        {results}
      </div>
    )
  }

  return (
    <div ref={rootRef} className="relative mb-[8px] shrink-0 px-[4px]">
      <Search
        className="pointer-events-none absolute start-[18px] top-1/2 size-3.5 -translate-y-1/2 text-[#8a8a8a]"
        aria-hidden
      />
      <input
        ref={inputRef}
        type="search"
        value={query}
        autoComplete="off"
        aria-label={t('nav.search')}
        placeholder={`${t('nav.search')}…`}
        className={cn(
          'h-[32px] w-full rounded-[8px] border border-white/10 bg-white/5 pe-10 ps-9 text-[13px] leading-[20px] font-[450] text-[#e3e3e3] outline-none',
          'placeholder:text-[#8a8a8a] focus:border-white/20 focus:bg-white/10',
        )}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onSearchKeyDown}
      />
      <kbd className="pointer-events-none absolute end-[8px] top-1/2 hidden -translate-y-1/2 rounded border border-white/10 bg-[#1a1a1a] px-1 py-px font-mono text-[9px] font-medium leading-none text-[#8a8a8a] sm:inline">
        ⌘K
      </kbd>
      {results}
    </div>
  )
}
