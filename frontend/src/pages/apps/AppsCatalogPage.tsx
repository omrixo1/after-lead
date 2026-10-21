import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Bell, Search, X } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { dt as tone, dtFont } from '@/components/data-table'
import {
  fetchConnectionStates,
  getAppsCatalog,
  peekAppsCatalog,
  type AppCatalogItem,
  type CatalogConnectionBadge,
} from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { fetchCarrierAccounts, type CarrierAccount } from '@/lib/shipping-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type StatusFilter = 'all' | 'connected' | 'idle' | 'action' | 'soon'
type SortId = 'nameAsc' | 'nameDesc'
type CardTone = 'connected' | 'idle' | 'action' | 'soon'

const NOTIFY_KEY = 'apps.notify'

export type AppsScope = 'platform' | 'tenant'

const ACTION_STATES = new Set(['ERROR', 'REQUESTED', 'READY_TO_INSTALL', 'IN_PROGRESS'])
const HIDDEN_KEYS = new Set(['youcan', 'prestashop', 'google_sheets', 'tunisia_express'])

function sectionOf(app: AppCatalogItem): 'store' | 'fulfillment' {
  if (app.section === 'fulfillment' || app.section === 'store') return app.section
  if (app.category === 'carrier' || app.category === 'fulfillment') return 'fulfillment'
  return 'store'
}

function toneOf(app: AppCatalogItem, badge?: CatalogConnectionBadge, accounts = 0): CardTone {
  if (app.comingSoon) return 'soon'
  if (sectionOf(app) === 'fulfillment') {
    if (accounts > 0) return 'connected'
    return 'idle'
  }
  if (badge?.state === 'CONNECTED') return 'connected'
  if (badge && ACTION_STATES.has(badge.state)) return 'action'
  return 'idle'
}

export function AppsCatalogPage({ scope: _scope }: { scope: AppsScope }) {
  const { t } = useI18n()
  const { token } = useAuth()
  const [items, setItems] = useState<AppCatalogItem[]>(() => peekAppsCatalog() ?? [])
  const [badges, setBadges] = useState<Record<string, CatalogConnectionBadge>>({})
  const [accounts, setAccounts] = useState<CarrierAccount[]>([])
  const [loading, setLoading] = useState(!peekAppsCatalog())
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [sort, setSort] = useState<SortId>('nameAsc')
  const [notified, setNotified] = useState<Record<string, boolean>>({})
  const base = '/app/apps'

  useEffect(() => {
    try {
      const raw = localStorage.getItem(NOTIFY_KEY)
      if (raw) setNotified(JSON.parse(raw) as Record<string, boolean>)
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    if (!peekAppsCatalog()) setLoading(true)
    getAppsCatalog(token)
      .then((rows) => {
        if (cancelled) return
        setItems(rows)
        setLoading(false)
      })
      .catch((err: Error) => {
        if (cancelled) return
        setError(err.message)
        setLoading(false)
      })
    fetchConnectionStates(token)
      .then((rows) => {
        if (!cancelled) setBadges(rows)
      })
      .catch(() => undefined)
    fetchCarrierAccounts(token)
      .then((rows) => {
        if (!cancelled) setAccounts(rows.items)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [token])

  const accountsByKey = useMemo(() => {
    const map = new Map<string, CarrierAccount[]>()
    for (const account of accounts) {
      const list = map.get(account.carrierKey) ?? []
      list.push(account)
      map.set(account.carrierKey, list)
    }
    return map
  }, [accounts])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    let rows = items.filter((app) => {
      if (HIDDEN_KEYS.has(app.key)) return false
      const card = toneOf(app, badges[app.key], accountsByKey.get(app.key)?.length ?? 0)
      if (status !== 'all' && card !== status) return false
      if (!needle) return true
      return (
        app.displayName.toLowerCase().includes(needle) ||
        app.description.toLowerCase().includes(needle)
      )
    })
    rows = [...rows].sort((a, b) => {
      const cmp = a.displayName.localeCompare(b.displayName, 'fr', { sensitivity: 'base' })
      return sort === 'nameDesc' ? -cmp : cmp
    })
    return rows
  }, [items, query, status, sort, badges, accountsByKey])

  const carriers = filtered.filter((app) => sectionOf(app) === 'fulfillment' && (app.group ?? 'carrier') === 'carrier')
  const internal = filtered.filter((app) => app.group === 'internal')
  const centers = filtered.filter((app) => app.group === 'center')
  const fulfillmentCount = carriers.length + internal.length + centers.length

  const hasFilters = query.trim().length > 0 || status !== 'all' || sort !== 'nameAsc'

  function clearFilters() {
    setQuery('')
    setStatus('all')
    setSort('nameAsc')
  }

  function notify(key: string) {
    const next = { ...notified, [key]: true }
    setNotified(next)
    localStorage.setItem(NOTIFY_KEY, JSON.stringify(next))
  }

  function renderCard(app: AppCatalogItem) {
    const carrierAccounts = accountsByKey.get(app.key) ?? []
    const badge = badges[app.key]
    const cardTone = toneOf(app, badge, carrierAccounts.length)
    const soon = cardTone === 'soon'
    const logo = appLogoSrc(app.key, app.logo)
    const logoBg = appLogoBg(app.key)
    const connected = cardTone === 'connected'
    let subtitle: string | null = null
    if (sectionOf(app) === 'store' && connected) {
      subtitle =
        (badge?.count ?? 0) > 1
          ? t('apps.manyStores', { count: badge?.count ?? 0 })
          : badge?.label || t('apps.oneStore')
    } else if (sectionOf(app) === 'fulfillment' && carrierAccounts.length > 0) {
      subtitle =
        carrierAccounts.length > 1
          ? t('apps.manyAccounts', { count: carrierAccounts.length })
          : carrierAccounts[0]?.name || t('apps.oneAccount')
    }
    const cta = soon
      ? notified[app.key]
        ? t('apps.notified')
        : t('apps.notify')
      : connected
        ? t('apps.manage')
        : t('apps.connect')

    const body = (
      <div
        className={cn(
          'group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition duration-200 dark:bg-[#242424] dark:shadow-none',
          soon
            ? 'border-dashed border-neutral-300 opacity-80 dark:border-neutral-700'
            : 'border-neutral-200/90 hover:-translate-y-0.5 hover:border-neutral-300 hover:shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:border-neutral-800 dark:hover:border-neutral-700',
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <span
            className={cn(
              'inline-flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-black/5 dark:border-white/10',
              app.key === 'shipper'
                ? 'bg-[#7ddb40]'
                : cn(
                    'p-2.5',
                    soon ? 'bg-neutral-100 grayscale dark:bg-neutral-900' : logoBg,
                    'dark:bg-neutral-900',
                  ),
            )}
          >
            <img src={logo} alt="" className="size-full object-contain" loading="lazy" />
          </span>
          <StatusPill tone={cardTone} t={t} />
        </div>
        <div className="mt-4 min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-semibold leading-5 tracking-tight text-neutral-900 dark:text-neutral-100">
            {app.displayName}
          </h3>
          <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-[18px] text-neutral-500 dark:text-neutral-400">
            {app.description}
          </p>
          {subtitle ? (
            <p className="mt-1 truncate text-[12px] font-medium text-neutral-700 dark:text-neutral-200">
              {subtitle}
            </p>
          ) : null}
        </div>
        {soon ? (
          <button
            type="button"
            disabled={Boolean(notified[app.key])}
            onClick={() => notify(app.key)}
            className="mt-4 inline-flex items-center gap-1.5 border-t border-neutral-100 pt-3 text-left text-[12px] font-medium text-neutral-500 disabled:cursor-default dark:border-neutral-800"
          >
            <Bell className="size-3.5" />
            {cta}
          </button>
        ) : (
          <div className="mt-4 border-t border-neutral-100 pt-3 text-[12px] font-medium text-neutral-500 transition group-hover:text-neutral-800 dark:border-neutral-800 dark:group-hover:text-neutral-200">
            {cta}
          </div>
        )}
      </div>
    )
    if (soon) return <div key={app.key}>{body}</div>
    return (
      <Link
        key={app.key}
        to={`${base}/${app.key}`}
        className="block outline-none focus-visible:rounded-2xl focus-visible:ring-2 focus-visible:ring-neutral-400"
      >
        {body}
      </Link>
    )
  }

  return (
    <section className={cn('min-h-full bg-[#f7f7f7] px-4 py-3 antialiased dark:bg-[#1a1a1a]', tone.primary)} style={dtFont}>
      <div className="mb-4">
        <h1 className="text-[18px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-50">
          {t('apps.title')}
        </h1>
        <p className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">{t('apps.lead')}</p>
      </div>
      <Link
        to="/app/settings/canaux"
        className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-neutral-300 bg-white px-4 py-3 transition hover:border-neutral-400 dark:border-neutral-700 dark:bg-[#242424] dark:hover:border-neutral-600"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
            {t('apps.channelsCard.title')}
          </span>
          <span className="block text-[12.5px] text-neutral-500 dark:text-neutral-400">
            {t('apps.channelsCard.body')}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-neutral-700 dark:text-neutral-200">
          {t('apps.channelsCard.cta')}
          <ArrowRight className="size-4" />
        </span>
      </Link>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex h-8 min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900">
          <Search className="size-3.5 shrink-0 text-neutral-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('apps.search')}
            className="w-full bg-transparent text-[13px] leading-5 font-normal text-neutral-900 outline-none placeholder:text-neutral-400 dark:text-neutral-100"
          />
          {query ? (
            <button
              type="button"
              aria-label={t('common.cancel')}
              onClick={() => setQuery('')}
              className="inline-flex size-5 items-center justify-center rounded text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </label>
        <FilterSelect ariaLabel={t('apps.filter.allStatus')} value={status} onChange={(value) => setStatus(value as StatusFilter)}>
          <option value="all">{t('apps.filter.allStatus')}</option>
          <option value="connected">{t('apps.filter.connected')}</option>
          <option value="idle">{t('apps.filter.idle')}</option>
          <option value="action">{t('apps.filter.action')}</option>
          <option value="soon">{t('apps.filter.soon')}</option>
        </FilterSelect>
        <FilterSelect ariaLabel={t('apps.sort.nameAsc')} value={sort} onChange={(value) => setSort(value as SortId)}>
          <option value="nameAsc">{t('apps.sort.nameAsc')}</option>
          <option value="nameDesc">{t('apps.sort.nameDesc')}</option>
        </FilterSelect>
        {hasFilters ? (
          <button
            type="button"
            onClick={clearFilters}
            className="h-8 shrink-0 rounded-lg px-2 text-[12px] font-medium text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
          >
            {t('common.cancel')}
          </button>
        ) : null}
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="h-[180px] animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#242424]" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 px-4 py-16 text-center text-[13px] text-neutral-500 dark:border-neutral-800">
          {t('apps.noMatch')}
        </div>
      ) : (
        <div className="space-y-8">
          {fulfillmentCount > 0 ? (
            <CatalogSection title={t('apps.section.fulfillment')} count={fulfillmentCount}>
              <div className="space-y-6">
                {carriers.length > 0 ? (
                  <CatalogGroup title={t('apps.group.carriers')} count={carriers.length}>
                    {carriers.map(renderCard)}
                  </CatalogGroup>
                ) : null}
                {internal.length > 0 ? (
                  <CatalogGroup title={t('apps.group.internal')} count={internal.length}>
                    {internal.map(renderCard)}
                  </CatalogGroup>
                ) : null}
                {centers.length > 0 ? (
                  <CatalogGroup title={t('apps.group.centers')} count={centers.length}>
                    {centers.map(renderCard)}
                  </CatalogGroup>
                ) : null}
              </div>
            </CatalogSection>
          ) : null}
        </div>
      )}
    </section>
  )
}

function CatalogSection({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 flex items-baseline gap-2 text-[15px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
        {title}
        <span className="text-[12px] font-medium text-neutral-400">{count}</span>
      </h2>
      {children}
    </section>
  )
}

function CatalogGroup({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-[12px] font-medium uppercase tracking-wide text-neutral-500">
        {title} <span className="normal-case tracking-normal text-neutral-400">{count}</span>
      </h3>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
    </div>
  )
}

function StatusPill({ tone, t }: { tone: CardTone; t: (key: MessageKey, vars?: Record<string, string | number>) => string }) {
  const label =
    tone === 'soon'
      ? t('apps.badge.soon')
      : tone === 'connected'
        ? t('apps.badge.CONNECTED')
        : tone === 'action'
          ? t('apps.badge.action')
          : t('apps.badge.NOT_REQUESTED')
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11px] font-medium',
        tone === 'connected' && 'bg-green-50 text-green-700',
        tone === 'action' && 'bg-amber-50 text-amber-800',
        tone === 'soon' && 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400',
        tone === 'idle' && 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
      )}
    >
      {label}
    </span>
  )
}

function FilterSelect({
  ariaLabel,
  value,
  onChange,
  children,
}: {
  ariaLabel: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-8 max-w-[190px] shrink-0 rounded-lg border border-neutral-200 bg-white px-2 text-[12px] leading-4 font-normal text-neutral-900 outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
    >
      {children}
    </select>
  )
}
