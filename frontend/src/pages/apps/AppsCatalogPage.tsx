import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Search, X } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { dt as tone, dtFont } from '@/components/data-table'
import { fetchConnectionStates, getAppsCatalog, peekAppsCatalog, type AppCatalogItem } from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const CATEGORY_KEY = {
  store: 'apps.category.store',
  marketplace: 'apps.category.marketplace',
  sheet: 'apps.category.sheet',
  api: 'apps.category.api',
} as const

type CategoryId = keyof typeof CATEGORY_KEY
type StatusFilter = 'all' | 'available' | 'soon'
type SortId = 'nameAsc' | 'nameDesc'

export type AppsScope = 'platform' | 'tenant'

export function AppsCatalogPage({ scope: _scope }: { scope: AppsScope }) {
  const { t } = useI18n()
  const { token } = useAuth()
  const [items, setItems] = useState<AppCatalogItem[]>(() => peekAppsCatalog() ?? [])
  const [states, setStates] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(!peekAppsCatalog())
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<'all' | CategoryId>('all')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [sort, setSort] = useState<SortId>('nameAsc')
  const base = '/app/apps'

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

    // Badges en arrière-plan — ne bloque pas l’affichage des cartes
    fetchConnectionStates(token)
      .then((connectionStates) => {
        if (!cancelled) setStates(connectionStates)
      })
      .catch(() => {
        /* badges optionnels */
      })

    return () => {
      cancelled = true
    }
  }, [token])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    let rows = items.filter((app) => {
      if (category !== 'all' && app.category !== category) return false
      if (status === 'available' && app.comingSoon) return false
      if (status === 'soon' && !app.comingSoon) return false
      if (!needle) return true
      return (
        app.displayName.toLowerCase().includes(needle) ||
        app.description.toLowerCase().includes(needle) ||
        app.key.toLowerCase().includes(needle)
      )
    })
    rows = [...rows].sort((a, b) => {
      const cmp = a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' })
      return sort === 'nameDesc' ? -cmp : cmp
    })
    return rows
  }, [items, query, category, status, sort])

  const hasFilters = query.trim().length > 0 || category !== 'all' || status !== 'all' || sort !== 'nameAsc'

  function clearFilters() {
    setQuery('')
    setCategory('all')
    setStatus('all')
    setSort('nameAsc')
  }

  return (
    <section className={cn('min-h-full bg-[#f7f7f7] px-4 py-3 antialiased dark:bg-[#1a1a1a]', tone.primary)} style={dtFont}>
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
        <FilterSelect ariaLabel={t('apps.filter.allCategories')} value={category} onChange={(value) => setCategory(value as 'all' | CategoryId)}>
          <option value="all">{t('apps.filter.allCategories')}</option>
          {(Object.keys(CATEGORY_KEY) as CategoryId[]).map((id) => (
            <option key={id} value={id}>{t(CATEGORY_KEY[id])}</option>
          ))}
        </FilterSelect>
        <FilterSelect ariaLabel={t('apps.filter.allStatus')} value={status} onChange={(value) => setStatus(value as StatusFilter)}>
          <option value="all">{t('apps.filter.allStatus')}</option>
          <option value="available">{t('apps.filter.available')}</option>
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

      {!loading && !error ? (
        <p className="mb-3 text-[12px] text-neutral-500">{t('apps.results', { count: filtered.length })}</p>
      ) : null}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div
              key={i}
              className="h-[180px] animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#242424]"
            />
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
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((app) => {
            const disabled = Boolean(app.comingSoon)
            const logo = appLogoSrc(app.key, app.logo)
            const logoBg = appLogoBg(app.key)
            const card = (
              <div
                className={cn(
                  'group relative flex h-full flex-col overflow-hidden rounded-2xl border border-neutral-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition duration-200 dark:border-neutral-800 dark:bg-[#242424] dark:shadow-none',
                  disabled
                    ? 'opacity-70'
                    : 'hover:-translate-y-0.5 hover:border-neutral-300 hover:shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:hover:border-neutral-700 dark:hover:shadow-[0_8px_24px_rgba(0,0,0,0.35)]',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={cn(
                      'inline-flex size-14 shrink-0 items-center justify-center rounded-2xl border border-black/5 p-2.5 dark:border-white/10',
                      logoBg,
                      'dark:bg-neutral-900',
                    )}
                  >
                    <img src={logo} alt="" className="size-full object-contain" loading="lazy" />
                  </span>
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {disabled ? (
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                        {t('apps.badge.soon')}
                      </span>
                    ) : (
                      <>
                        <StateBadge state={states[app.key] || 'NOT_REQUESTED'} t={t} />
                        <span className="inline-flex size-7 items-center justify-center rounded-full text-neutral-400 opacity-0 transition group-hover:opacity-100 dark:text-neutral-500">
                          <ArrowUpRight className="size-4" />
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <div className="mt-4 min-w-0 flex-1">
                  <h3 className="truncate text-[15px] font-semibold leading-5 tracking-tight text-neutral-900 dark:text-neutral-100">
                    {app.displayName}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-[18px] text-neutral-500 dark:text-neutral-400">
                    {app.description}
                  </p>
                </div>
                {!disabled ? (
                  <div className="mt-4 border-t border-neutral-100 pt-3 text-[12px] font-medium text-neutral-500 transition group-hover:text-neutral-800 dark:border-neutral-800 dark:group-hover:text-neutral-200">
                    {t('apps.connect')}
                  </div>
                ) : null}
              </div>
            )
            if (disabled) return <div key={app.key}>{card}</div>
            return (
              <Link
                key={app.key}
                to={`${base}/${app.key}`}
                className="block outline-none focus-visible:rounded-2xl focus-visible:ring-2 focus-visible:ring-neutral-400"
              >
                {card}
              </Link>
            )
          })}
        </div>
      )}
    </section>
  )
}

function StateBadge({ state, t }: { state: string; t: (key: MessageKey) => string }) {
  const key = (`apps.badge.${state}` in {
    'apps.badge.NOT_REQUESTED': 1,
    'apps.badge.REQUESTED': 1,
    'apps.badge.READY_TO_INSTALL': 1,
    'apps.badge.CONNECTED': 1,
    'apps.badge.ERROR': 1,
    'apps.badge.DISCONNECTED': 1,
  }
    ? (`apps.badge.${state}` as MessageKey)
    : 'apps.badge.NOT_REQUESTED')
  const label = t(key)
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11px] font-medium',
        state === 'CONNECTED' && 'bg-green-50 text-green-700',
        state === 'REQUESTED' && 'bg-amber-50 text-amber-800',
        state === 'READY_TO_INSTALL' && 'bg-teal-50 text-teal-800',
        state === 'ERROR' && 'bg-red-50 text-red-700',
        (state === 'NOT_REQUESTED' || state === 'DISCONNECTED') && 'bg-neutral-100 text-neutral-600',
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
