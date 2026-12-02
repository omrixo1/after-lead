import { Search, Store } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { RAIL_FLYOUT_OFFSET, RailTooltip, railItemClass, useRailSide } from '@/components/layout/sidebar-rail'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { SEARCH_ARIA } from '@/lib/keyboard-shortcuts'
import {
  ALL_MERCHANT_NAV_GROUPS,
  MERCHANT_TOP_NAV,
} from '@/lib/merchant-nav'
import { requestOpenStoreSwitcher, useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'

const EXTRA_LINKS: { to: string; key: MessageKey; managersOnly?: boolean }[] = [
  { to: '/app/orders/supervision', key: 'nav.orders.supervision', managersOnly: true },
]

type SearchHit =
  | { kind: 'nav'; to: string; key: MessageKey }
  | { kind: 'action'; id: 'change-store'; key: MessageKey }

export function SidebarSearch({ collapsed }: { collapsed: boolean }) {
  const { t } = useI18n()
  const { user } = useAuth()
  const navigate = useNavigate()
  const { showSwitcher } = useStoreScope()
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const railSide = useRailSide()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const canSupervise = canManageApps(user)

  const links = useMemo(() => {
    type SearchLink = { to: string; key: MessageKey; managersOnly?: boolean }
    const fromNav: SearchLink[] = [
      ...MERCHANT_TOP_NAV.map((i) => ({ to: i.to, key: i.labelKey as MessageKey })),
      ...ALL_MERCHANT_NAV_GROUPS.flatMap((g) =>
        g.items.map((i) => ({
          to: i.to,
          key: i.labelKey as MessageKey,
          managersOnly: i.managersOnly,
        })),
      ),
      ...EXTRA_LINKS,
    ]
    const seen = new Set<string>()
    return fromNav
      .filter((link) => !link.managersOnly || canSupervise)
      .filter((link) => {
        if (seen.has(link.to)) return false
        seen.add(link.to)
        return true
      })
  }, [canSupervise])

  const needle = query.trim().toLowerCase()
  const hits = useMemo(() => {
    const navHits: SearchHit[] = (needle ? links.filter((link) => t(link.key).toLowerCase().includes(needle)) : links).map(
      (link) => ({ kind: 'nav', to: link.to, key: link.key }),
    )
    const changeLabel = t('brandFilter.changeStore')
    const storeAction: SearchHit | null =
      showSwitcher && (!needle || changeLabel.toLowerCase().includes(needle) || 'boutique'.includes(needle) || 'store'.includes(needle))
        ? { kind: 'action', id: 'change-store', key: 'brandFilter.changeStore' }
        : null
    return storeAction ? [storeAction, ...navHits] : navHits
  }, [needle, t, links, showSwitcher])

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
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false)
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
    setQuery('')
    setOpen(false)
    inputRef.current?.blur()
    if (hit.kind === 'action') {
      window.setTimeout(() => requestOpenStoreSwitcher(), 0)
      return
    }
    navigate(hit.to)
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
        ref={panelRef}
        role="listbox"
        className={cn(
          'z-50 max-h-[min(280px,40vh)] overflow-y-auto rounded-[10px] border border-white/10 bg-[#1c1c1c] p-1 shadow-[0_12px_32px_rgba(0,0,0,0.45)]',
          collapsed ? 'w-[240px]' : 'absolute inset-x-[4px] top-full mt-1',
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
              onChange={(e) => {
                setQuery(e.target.value)
                setOpen(true)
              }}
              onKeyDown={onSearchKeyDown}
              onFocus={() => setOpen(true)}
              placeholder={t('nav.search')}
              className="h-8 w-full rounded-md border-0 bg-white/5 pe-2 ps-8 text-[13px] text-neutral-100 outline-none placeholder:text-[#8a8a8a]"
            />
          </div>
        ) : null}
        {hits.length === 0 ? (
          <p className="px-2 py-2 text-[12px] text-neutral-500">{t('nav.searchEmpty')}</p>
        ) : (
          hits.map((hit, index) => (
            <button
              key={hit.kind === 'nav' ? hit.to : hit.id}
              type="button"
              role="option"
              aria-selected={index === active}
              className={cn(
                'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-[13px] text-neutral-200',
                index === active ? 'bg-white/10' : 'hover:bg-white/5',
              )}
              onMouseEnter={() => setActive(index)}
              onClick={() => go(index)}
            >
              {hit.kind === 'action' ? <Store className="size-3.5 shrink-0 opacity-70" aria-hidden /> : null}
              {t(hit.key)}
            </button>
          ))
        )}
      </div>
    ) : null

  return (
    <div ref={rootRef} className={cn('relative mb-1', !collapsed && 'px-1')}>
      {collapsed ? (
        <Popover open={open}>
          <RailTooltip label={t('nav.search')} hint="⌘K">
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={t('nav.search')}
                aria-keyshortcuts={SEARCH_ARIA}
                className={railItemClass(open)}
                onClick={() => {
                  setOpen(true)
                  window.setTimeout(() => inputRef.current?.focus(), 0)
                }}
              >
                <Search />
              </button>
            </PopoverTrigger>
          </RailTooltip>
          <PopoverContent
            side={railSide}
            align="start"
            sideOffset={RAIL_FLYOUT_OFFSET}
            className="w-auto border-0 bg-transparent p-0 shadow-none"
            onOpenAutoFocus={(e) => {
              e.preventDefault()
              inputRef.current?.focus()
            }}
            onEscapeKeyDown={() => setOpen(false)}
          >
            {results}
          </PopoverContent>
        </Popover>
      ) : (
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#8a8a8a]"
            aria-hidden
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setOpen(true)
            }}
            onKeyDown={onSearchKeyDown}
            onFocus={() => setOpen(true)}
            placeholder={t('nav.search')}
            className="h-9 w-full rounded-[8px] border-0 bg-neutral-900 pe-2 ps-8 text-[13px] text-neutral-100 outline-none ring-1 ring-white/10 placeholder:text-[#8a8a8a] focus:ring-white/20"
          />
        </div>
      )}
      {collapsed ? null : results}
    </div>
  )
}
