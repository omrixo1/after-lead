import { Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { RAIL_FLYOUT_OFFSET, RailTooltip, railItemClass, useRailSide } from '@/components/layout/sidebar-rail'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { SearchResults } from '@/components/ui/search-results'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { SEARCH_ARIA } from '@/lib/keyboard-shortcuts'
import { HR_MODULE_ENABLED } from '@/lib/hr-features'
import {
  ALL_MERCHANT_NAV_GROUPS,
  MERCHANT_TOP_NAV,
} from '@/lib/merchant-nav'
import { useMyAccess } from '@/lib/use-my-access'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'

const EXTRA_LINKS: {
  to: string
  key: MessageKey
  viewPermission?: string | readonly string[]
  managersOnly?: boolean
}[] = [
  {
    to: '/app/orders/supervision',
    key: 'nav.orders.supervision',
    viewPermission: 'confirmation.supervise',
    managersOnly: true,
  },
]

export function SidebarSearch({ collapsed }: { collapsed: boolean }) {
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const { boutiques, select: selectBoutique } = useStoreScope()
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const railSide = useRailSide()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const canSupervise = hasUiPermission('confirmation.supervise')

  const links = useMemo(() => {
    type SearchLink = {
      to: string
      key: MessageKey
      viewPermission?: string | readonly string[]
      managersOnly?: boolean
    }
    const fromNav: SearchLink[] = [
      ...MERCHANT_TOP_NAV.map((i) => ({
        to: i.to,
        key: i.labelKey as MessageKey,
        viewPermission: i.viewPermission,
      })),
      ...ALL_MERCHANT_NAV_GROUPS.filter((g) => g.id !== 'hr' || HR_MODULE_ENABLED).flatMap((g) =>
        g.items.map((i) => ({
          to: i.to,
          key: i.labelKey as MessageKey,
          viewPermission: i.viewPermission,
          managersOnly: i.managersOnly,
        })),
      ),
      ...EXTRA_LINKS,
    ]
    const seen = new Set<string>()
    return fromNav
      .filter((link) => !link.managersOnly || canSupervise)
      .filter((link) => {
        const perm = link.viewPermission
        if (!perm) return true
        return typeof perm === 'string' ? can(perm) : perm.some((p) => can(p))
      })
      .filter((link) => {
        if (seen.has(link.to)) return false
        seen.add(link.to)
        return true
      })
  }, [canSupervise, can])

  const needle = query.trim().toLowerCase()
  const hits = useMemo(() => {
    type SearchHit =
      | { kind: 'nav'; id: string; label: string; to: string }
      | { kind: 'store'; id: string; label: string; boutiqueId: string | null }
    const navHits: SearchHit[] = (needle
      ? links.filter((link) => t(link.key).toLowerCase().includes(needle))
      : links
    ).map((link) => ({
      kind: 'nav',
      id: `nav:${link.to}`,
      label: t(link.key),
      to: link.to,
    }))
    if (!needle || boutiques.length < 2) return navHits
    const storeHits: SearchHit[] = []
    if (t('acct.allStores').toLowerCase().includes(needle)) {
      storeHits.push({
        kind: 'store',
        id: 'store:all',
        label: `${t('acct.stores')} · ${t('acct.allStores')}`,
        boutiqueId: null,
      })
    }
    for (const b of boutiques) {
      if (
        b.name.toLowerCase().includes(needle) ||
        (b.shopDomain ?? '').toLowerCase().includes(needle)
      ) {
        storeHits.push({
          kind: 'store',
          id: `store:${b.id}`,
          label: `${t('acct.stores')} · ${b.name}`,
          boutiqueId: b.id,
        })
      }
    }
    return [...storeHits, ...navHits]
  }, [needle, t, links, boutiques])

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
    if (hit.kind === 'store') {
      selectBoutique(hit.boutiqueId)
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
              name="app-search"
              autoComplete="off"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setOpen(true)
              }}
              onKeyDown={onSearchKeyDown}
              onFocus={() => setOpen(true)}
              placeholder={t('nav.search')}
              className="h-8 w-full rounded-md border-0 bg-white/5 pe-2 ps-8 text-body-md text-neutral-100 outline-none placeholder:text-[#8a8a8a]"
            />
          </div>
        ) : null}
        {needle ? (
          <SearchResults
            query={needle}
            isPending={false}
            isFetching={false}
            isFetched
            itemCount={hits.length}
            emptyGeneric
            rowKind="text"
            className="text-neutral-200"
            listProps={{ className: 'p-0' }}
          >
            {hits.map((hit, index) => (
              <li key={hit.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-body-md text-neutral-200',
                    index === active ? 'bg-white/10' : 'hover:bg-white/5',
                  )}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => go(index)}
                >
                  {hit.label}
                </button>
              </li>
            ))}
          </SearchResults>
        ) : (
          hits.map((hit, index) => (
            <button
              key={hit.id}
              type="button"
              role="option"
              aria-selected={index === active}
              className={cn(
                'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-body-md text-neutral-200',
                index === active ? 'bg-white/10' : 'hover:bg-white/5',
              )}
              onMouseEnter={() => setActive(index)}
              onClick={() => go(index)}
            >
              {hit.label}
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
            className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-[#a6a6a6]"
            aria-hidden
          />
          <input
            ref={inputRef}
            type="search"
            name="app-search"
            autoComplete="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setOpen(true)
            }}
            onKeyDown={onSearchKeyDown}
            onFocus={() => setOpen(true)}
            placeholder={t('nav.search')}
            aria-keyshortcuts={SEARCH_ARIA}
            className="h-[36px] w-full rounded-[13px] border-0 bg-[rgba(255,255,255,0.12)] pe-[52px] ps-8 text-body-md font-[450] tracking-[-0.13px] text-[#dcdcdc] outline-none placeholder:text-[#a6a6a6] focus-visible:ring-2 focus-visible:ring-white/20"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute end-2 top-1/2 flex -translate-y-1/2 items-center rounded-[8px] bg-[rgba(255,255,255,0.1)] px-1.5 py-0.5 text-body-xs leading-none text-[#a6a6a6]"
          >
            ⌘K
          </span>
        </div>
      )}
      {collapsed ? null : results}
    </div>
  )
}
