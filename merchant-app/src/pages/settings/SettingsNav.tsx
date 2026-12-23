import { useIsRestoring, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Building2,
  ClipboardCheck,
  GitBranch,
  Package,
  ScrollText,
  Sparkles,
  Store,
  Truck,
  User,
  UsersRound,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type KeyboardEvent } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'

import { usableLogoUrl } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { SETTINGS_NAV_ENTER_MS } from '@/components/layout/use-settings-chrome'
import { fetchCompany } from '@/lib/company-api'
import { useChannelOptionsQuery } from '@/lib/config-queries'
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
import { expectedSettingsNavRows, rememberSettingsNavShape } from '@/pages/settings/settings-nav-memory'
import { SettingsNavHeader, SettingsNavListSkeleton } from '@/pages/settings/settings-nav-shell'
import { settingsNavSx } from '@/pages/settings/settings-nav-sx'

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
    <span className={settingsNavSx.readOnly}>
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
      <strong className={settingsNavSx.match}>{parts.match}</strong>
      {parts.after}
    </>
  )
}

export function SettingsNav({
  leaving = false,
  enter = false,
  className,
}: {
  leaving?: boolean
  /** Play the staggered entrance (only when coming from outside settings). */
  enter?: boolean
  className?: string
}) {
  const { t } = useI18n()
  const { user, token } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const { access, loaded, can } = useMyAccess(token)
  const restoring = useIsRestoring()
  const scope = useQueryScope()
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [activeHit, setActiveHit] = useState(0)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    settingsNavMountCount += 1
  }, [])

  // Once bars were shown, only the list enters (the header is already on screen).
  const [skeletonShown, setSkeletonShown] = useState(false)
  const [revealDone, setRevealDone] = useState(false)
  if (!loaded && !restoring && !skeletonShown) setSkeletonShown(true)
  const [revealPath, setRevealPath] = useState<string | null>(null)
  if (skeletonShown && loaded && revealPath === null) setRevealPath(location.pathname)
  // Navigating on ends the entrance, so nothing can replay it.
  const revealing = revealPath !== null && !revealDone && location.pathname.startsWith(revealPath)
  if (revealPath !== null && !revealDone && !revealing) setRevealDone(true)
  useEffect(() => {
    if (!revealing) return
    const id = window.setTimeout(() => setRevealDone(true), SETTINGS_NAV_ENTER_MS)
    return () => window.clearTimeout(id)
  }, [revealing])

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
  const channelsQ = useChannelOptionsQuery(token, scope)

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
  const stores = channelsQ.data?.boutiques ?? []
  const shopDomain =
    stores.find((b) => b.isDefault && b.shopDomain?.trim())?.shopDomain?.trim() ||
    stores.find((b) => b.shopDomain?.trim())?.shopDomain?.trim() ||
    ''
  const domain = shopDomain.replace(/^https?:\/\//, '')
  const logo = usableLogoUrl(companyQ.data?.logo) || usableLogoUrl(user?.tenantLogo)

  const userId = user?.id
  const tenantId = user?.tenantId
  const rows = visible.length
  useEffect(() => {
    if (!loaded || !userId || !tenantId) return
    rememberSettingsNavShape({ userId, tenantId, rows, companyName, domain, logo: logo ?? null })
  }, [loaded, userId, tenantId, rows, companyName, domain, logo])

  return (
    <aside
      data-testid="settings-nav"
      data-settings-nav-mounts={settingsNavMountCount}
      className={cn(
        settingsNavSx.panel,
        leaving ? 'settings-nav-leave' : enter && !skeletonShown && 'settings-nav-enter',
        className,
      )}
    >
      <SettingsNavHeader
        onBack={goBack}
        inputRef={searchRef}
        inputProps={{ value: query, onChange: (e) => setQuery(e.target.value), onKeyDown: onSearchKey }}
        companyName={companyName}
        domain={domain}
        logo={logo}
        companyTo={visible.some((i) => i.id === 'settings.company') ? '/app/settings/entreprise' : '/app/settings/compte'}
      />

      <div ref={listRef} className="mt-[12px] min-h-0 flex-1 overflow-y-auto px-[16px]">
        {!loaded ? (
          // Restoring the on-disk cache takes a few ms: stay empty rather than flash bars.
          restoring ? null : <SettingsNavListSkeleton rows={expectedSettingsNavRows(user)} />
        ) : searching ? (
          <div role="listbox" aria-label={t('settings.nav.search')} className="flex flex-col gap-[2px]">
            {hits.length === 0 ? (
              <p className={settingsNavSx.empty}>{t('settings.nav.searchEmpty')}</p>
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
                  className={cn(settingsNavSx.hit, index === activeHit && settingsNavSx.hitActive)}
                >
                  <span className="min-w-0 flex-1 truncate">
                    <Highlighted text={hit.label} query={query} />
                    {hit.parentLabel ? (
                      <span className={cn('ms-1', settingsNavSx.muted)}>
                        · <Highlighted text={hit.parentLabel} query={query} />
                      </span>
                    ) : null}
                  </span>
                </button>
              ))
            )}
          </div>
        ) : (
          <nav
            className={cn('flex flex-col gap-[2px]', revealing && 'settings-nav-enter')}
            aria-label={t('settings.nav.back')}
          >
            {visible.map((item, index) => {
              const Icon = SETTINGS_ICONS[item.id] ?? User
              const active = resolved.settingsMenuId === item.id
              return (
                <NavLink
                  key={item.id}
                  to={item.to}
                  onPointerEnter={() => prefetchRoute(item.to, prefetchCtx)}
                  onFocus={() => prefetchRoute(item.to, prefetchCtx)}
                  data-testid="settings-nav-item"
                  style={{ '--i': index + 1 } as CSSProperties}
                  className={cn(settingsNavSx.item, active && settingsNavSx.itemActive)}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'settings-nav-active absolute inset-y-[6px] start-0 w-[2px] rounded-full bg-brand-orange',
                      active ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  <Icon className={active ? settingsNavSx.iconActive : settingsNavSx.icon} strokeWidth={1.75} />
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
