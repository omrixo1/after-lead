import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Building2,
  ChevronLeft,
  ClipboardCheck,
  GitBranch,
  Package,
  ScrollText,
  Search,
  Sparkles,
  Store,
  Truck,
  User,
  UsersRound,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type KeyboardEvent } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'

import { initialsOf, Input } from '@afterlead/ui'
import { usableLogoUrl } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { fetchCompany } from '@/lib/company-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { resolveNav } from '@/lib/nav-config'
import { queryKeys } from '@/lib/query-keys'
import { prefetchRoute, type RoutePrefetchContext } from '@/lib/route-prefetch'
import { settingsReturnPath } from '@/lib/settings-return'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  highlightMatch,
  matchSettingsSearch,
  settingsSearchIndex,
} from '@/pages/settings/settings-search'
import {
  isSettingsItemReadOnly,
  visibleSettingsNav,
} from '@/pages/settings/settings-nav-access'

type SettingsIcon = ComponentType<{ className?: string; strokeWidth?: number }>

const SETTINGS_ICONS: Record<string, SettingsIcon> = {
  'settings.account': User,
  'settings.company': Building2,
  'settings.brands': Store,
  'settings.team': UsersRound,
  'settings.workflow': GitBranch,
  'settings.confirmation': ClipboardCheck,
  'settings.inventory': Package,
  'settings.shipping': Truck,
  'settings.ai': Sparkles,
  'settings.activity': ScrollText,
}

/** Test hook: increments on every SettingsNav mount. */
export let settingsNavMountCount = 0
export function resetSettingsNavMountCount() {
  settingsNavMountCount = 0
}

function ReadOnlyBadge() {
  const { t } = useI18n()
  return (
    <span className="ms-auto rounded bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
      {t('settings.nav.readOnly')}
    </span>
  )
}

function Highlighted({ text, query }: { text: string; query: string }) {
  const parts = highlightMatch(text, query)
  if (!parts) return <>{text}</>
  return (
    <>
      {parts.before}
      <strong>{parts.match}</strong>
      {parts.after}
    </>
  )
}

export function SettingsNav({
  leaving = false,
  className,
}: {
  leaving?: boolean
  className?: string
}) {
  const { t } = useI18n()
  const { user, token } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const { access, can } = useMyAccess(token)
  const scope = useQueryScope()
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [activeHit, setActiveHit] = useState(0)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    settingsNavMountCount += 1
  }, [])

  const settingsAccess = useMemo(
    () => ({
      isAdmin: Boolean(access?.isAdmin),
      can,
      user,
    }),
    [access?.isAdmin, can, user],
  )
  const visible = useMemo(() => visibleSettingsNav(settingsAccess), [settingsAccess])
  const resolved = resolveNav(location.pathname, location.search)

  const companyQ = useQuery({
    queryKey: scope ? queryKeys.config.settings(scope, 'company') : ['config', 'company', 'disabled'],
    queryFn: () => fetchCompany(token!),
    enabled: Boolean(token && scope),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  })

  const prefetchCtx: RoutePrefetchContext | null =
    token && scope ? { queryClient, token, scope, boutiqueId: null } : null

  const entries = useMemo(() => settingsSearchIndex(visible, settingsAccess), [visible, settingsAccess])
  const hits = useMemo(() => matchSettingsSearch(entries, query, t), [entries, query, t])
  const searching = query.trim().length > 0

  useEffect(() => {
    setActiveHit(0)
  }, [query])

  const goBack = () => {
    void navigate(settingsReturnPath())
  }

  const goHit = (index: number) => {
    const hit = hits[index]
    if (!hit) return
    const href = hit.hash ? `${hit.to}#${hit.hash}` : hit.to
    setQuery('')
    void navigate(href)
  }

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const target = event.target
      const inField =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if (inField) {
        if (target === searchRef.current && query) {
          event.preventDefault()
          setQuery('')
        }
        return
      }
      event.preventDefault()
      goBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // goBack closes over navigate
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query])

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!searching) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveHit((i) => Math.min(hits.length - 1, i + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveHit((i) => Math.max(0, i - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      goHit(activeHit)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setQuery('')
    }
  }

  const companyName =
    companyQ.data?.tradeName?.trim() || user?.tenantName?.trim() || t('settings.nav.companyAria')
  const domain = user?.tenantSlug?.trim() || companyQ.data?.website?.replace(/^https?:\/\//, '') || ''
  const logo = usableLogoUrl(companyQ.data?.logo) || usableLogoUrl(user?.tenantLogo)

  return (
    <aside
      data-testid="settings-nav"
      data-settings-nav-mounts={settingsNavMountCount}
      className={cn(
        'flex h-full min-h-0 w-[240px] shrink-0 flex-col overflow-hidden bg-surface-1 px-0 py-[12px]',
        leaving ? 'settings-nav-leave' : 'settings-nav-enter',
        className,
      )}
    >
      <div className="settings-nav-stagger flex flex-col gap-[8px] px-[16px]" style={{ '--i': 0 } as CSSProperties}>
        <button
          type="button"
          aria-label={t('settings.nav.backAria')}
          onClick={goBack}
          className="flex h-[28px] items-center gap-[6px] rounded-[8px] px-[4px] text-nav font-medium text-neutral-800 hover:bg-neutral-100 dark:text-neutral-100 dark:hover:bg-neutral-800"
        >
          <ChevronLeft className="size-4 shrink-0 rtl:rotate-180" strokeWidth={1.75} aria-hidden />
          <span>{t('settings.nav.back')}</span>
        </button>
        <label className="relative block">
          <Search
            className="pointer-events-none absolute start-[8px] top-1/2 size-4 -translate-y-1/2 text-neutral-400"
            strokeWidth={1.75}
            aria-hidden
          />
          <Input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
            placeholder={t('settings.nav.search')}
            aria-label={t('settings.nav.search')}
            autoComplete="off"
            className="h-[28px] rounded-[8px] ps-[28px] text-nav"
          />
        </label>
        <NavLink
          to={visible.some((i) => i.id === 'settings.company') ? '/app/settings/entreprise' : '/app/settings/compte'}
          aria-label={t('settings.nav.companyAria')}
          className="flex items-center gap-[8px] rounded-[8px] px-[4px] py-[6px] hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          {logo ? (
            <img src={logo} alt="" className="size-8 shrink-0 rounded-[8px] object-cover" />
          ) : (
            <span className="flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-neutral-200 text-body-xs font-semibold text-neutral-700 dark:bg-neutral-700 dark:text-neutral-100">
              {initialsOf(companyName)}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-nav font-medium text-neutral-900 dark:text-neutral-50">
              {companyName}
            </span>
            {domain ? (
              <span className="block truncate text-body-sm text-neutral-500 dark:text-neutral-400">{domain}</span>
            ) : null}
          </span>
        </NavLink>
      </div>

      <div ref={listRef} className="mt-[12px] min-h-0 flex-1 overflow-y-auto px-[16px]">
        {searching ? (
          <div role="listbox" aria-label={t('settings.nav.search')} className="flex flex-col gap-[2px]">
            {hits.length === 0 ? (
              <p className="px-[8px] py-[6px] text-nav text-neutral-500">{t('settings.nav.searchEmpty')}</p>
            ) : (
              hits.map((hit, index) => (
                <button
                  key={hit.id}
                  type="button"
                  role="option"
                  aria-selected={index === activeHit}
                  data-testid={`settings-search-hit-${hit.id}`}
                  onMouseEnter={() => {
                    setActiveHit(index)
                    prefetchRoute(hit.to, prefetchCtx)
                  }}
                  onFocus={() => prefetchRoute(hit.to, prefetchCtx)}
                  onClick={() => goHit(index)}
                  className={cn(
                    'settings-nav-active flex min-h-[28px] w-full items-center rounded-[8px] px-[8px] text-start text-nav',
                    index === activeHit
                      ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50'
                      : 'text-neutral-700 hover:bg-neutral-50 dark:text-neutral-300 dark:hover:bg-neutral-800/70',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">
                    <Highlighted text={hit.label} query={query} />
                    {hit.parentLabel ? (
                      <span className="ms-1 text-neutral-400">
                        · <Highlighted text={hit.parentLabel} query={query} />
                      </span>
                    ) : null}
                  </span>
                </button>
              ))
            )}
          </div>
        ) : (
          <nav className="flex flex-col gap-[2px]" aria-label={t('settings.nav.back')}>
            {visible.map((item, index) => {
              const Icon = SETTINGS_ICONS[item.id] ?? User
              const active = resolved.settingsMenuId === item.id
              return (
                <NavLink
                  key={item.id}
                  to={item.to}
                  onPointerEnter={() => prefetchRoute(item.to, prefetchCtx)}
                  onFocus={() => prefetchRoute(item.to, prefetchCtx)}
                  style={{ '--i': index + 1 } as CSSProperties}
                  className={cn(
                    'settings-nav-stagger settings-nav-active relative flex h-[28px] items-center gap-[8px] rounded-[8px] px-[8px] text-nav',
                    active
                      ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50'
                      : 'text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800/70 dark:hover:text-neutral-100',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'settings-nav-active absolute inset-y-[6px] start-0 w-[2px] rounded-full bg-brand-orange',
                      active ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  <Icon className="size-4 shrink-0" strokeWidth={1.75} />
                  <span className="min-w-0 flex-1 truncate">{t(item.labelKey as MessageKey)}</span>
                  {isSettingsItemReadOnly(item.id, settingsAccess) ? <ReadOnlyBadge /> : null}
                </NavLink>
              )
            })}
          </nav>
        )}
      </div>
    </aside>
  )
}
