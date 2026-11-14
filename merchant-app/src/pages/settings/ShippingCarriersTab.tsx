import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Bell, Search, X } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button, IconButton } from '@/components/ui/button'
import {
  getAppsCatalog,
  type AppCatalogItem,
  type CatalogConnectionBadge,
} from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useConnectionStatesQuery } from '@/lib/integrations-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { FilterSelect, FilterSelectItem } from '@afterlead/ui'

type StatusFilter = 'all' | 'connected' | 'idle' | 'soon'
type SortId = 'nameAsc' | 'nameDesc'
type CardTone = 'connected' | 'idle' | 'soon' | 'error' | 'expired'

const NOTIFY_KEY = 'apps.notify'
const DETAIL_BASE = '/app/settings/livraison'
const HIDDEN_KEYS = new Set([
  'youcan',
  'prestashop',
  'google_sheets',
  'tunisia_express',
  'first_delivery',
  'aramex',
  'fulfillment_center',
])

function toneOf(app: AppCatalogItem, badge: CatalogConnectionBadge | undefined): CardTone {
  if (app.comingSoon) return 'soon'
  if (!badge || badge.count === 0) return 'idle'
  if (badge.state === 'ERROR') return 'error'
  if (badge.state === 'EXPIRED') return 'expired'
  if (badge.state === 'CONNECTED') return 'connected'
  // Compte présent mais état pipeline / autre → traité comme connecté pour le CTA.
  return badge.count > 0 ? 'connected' : 'idle'
}

/**
 * Onglet « Transporteurs & fulfillment » de Réglages → Livraison :
 * statut depuis GET /apps/connection-states (même clé TanStack que Connexions).
 */
export function ShippingCarriersTab() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const statesQ = useConnectionStatesQuery(token, scope)
  const [items, setItems] = useState<AppCatalogItem[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [sort, setSort] = useState<SortId>('nameAsc')
  const [notified, setNotified] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(NOTIFY_KEY)
      if (raw) return JSON.parse(raw) as Record<string, boolean>
    } catch {
      /* notify-only */
    }
    return {}
  })

  useEffect(() => {
    if (!token) return
    let cancelled = false
    setCatalogLoading(true)
    getAppsCatalog(token)
      .then((rows) => {
        if (cancelled) return
        setItems(rows)
        setCatalogLoading(false)
      })
      .catch((err: Error) => {
        if (cancelled) return
        setError(err.message)
        setCatalogLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const states = statesQ.data
  const loading = catalogLoading || statesQ.isLoading
  const loadError = error || (statesQ.error instanceof Error ? statesQ.error.message : null)

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const rows = items.filter((app) => {
      if (HIDDEN_KEYS.has(app.key)) return false
      if (app.section !== 'fulfillment' && app.category !== 'carrier' && app.category !== 'fulfillment') {
        return false
      }
      const card = toneOf(app, states?.[app.key])
      if (status === 'connected' && card !== 'connected' && card !== 'error' && card !== 'expired') {
        return false
      }
      if (status === 'idle' && card !== 'idle') return false
      if (status === 'soon' && card !== 'soon') return false
      if (!needle) return true
      return (
        app.displayName.toLowerCase().includes(needle) ||
        app.description.toLowerCase().includes(needle)
      )
    })
    return [...rows].sort((a, b) => {
      const cmp = a.displayName.localeCompare(b.displayName, 'fr', { sensitivity: 'base' })
      return sort === 'nameDesc' ? -cmp : cmp
    })
  }, [items, query, status, sort, states])

  const carriers = filtered.filter((app) => (app.group ?? 'carrier') === 'carrier')
  const internal = filtered.filter((app) => app.group === 'internal')
  const centers = filtered.filter((app) => app.group === 'center')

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
    const badge = states?.[app.key]
    const cardTone = toneOf(app, badge)
    const soon = cardTone === 'soon'
    const logo = appLogoSrc(app.key, app.logo)
    const logoBg = appLogoBg(app.key)
    const connected = cardTone === 'connected' || cardTone === 'error' || cardTone === 'expired'
    const subtitle =
      badge && badge.count > 1
        ? t('apps.manyAccounts', { count: badge.count })
        : badge && badge.count === 1
          ? badge.label || t('apps.oneAccount')
          : null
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
          'group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition duration-200 dark:bg-neutral-800 dark:shadow-none',
          soon
            ? 'border-dashed border-neutral-300 opacity-80 dark:border-neutral-700'
            : 'border-neutral-200/90 hover:-translate-y-0.5 hover:border-neutral-300 hover:shadow-[0_8px_24px_rgba(0,0,0,0.08)] dark:border-neutral-800 dark:hover:border-neutral-700',
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <span
            style={app.key === 'shipper' ? { backgroundColor: '#7ddb40' } : undefined}
            className={cn(
              'inline-flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-black/5 dark:border-white/10',
              app.key === 'shipper'
                ? ''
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
          <Button
            variant="ghost"
            size="sm"
            disabled={Boolean(notified[app.key])}
            onClick={() => notify(app.key)}
            className="mt-4 h-auto w-full justify-start gap-1.5 rounded-none border-t border-neutral-100 px-0 pt-3 text-left text-[12px] font-medium text-neutral-500 active:scale-100 dark:border-neutral-800"
          >
            <Bell className="size-3.5" />
            {cta}
          </Button>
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
        to={connected ? `${DETAIL_BASE}/${app.key}` : `/app/settings/integrations/p/${app.key}`}
        className="block outline-none focus-visible:rounded-2xl focus-visible:ring-2 focus-visible:ring-neutral-400"
      >
        {body}
      </Link>
    )
  }

  return (
    <div>
      <p className="mb-4 text-[13px] text-neutral-500 dark:text-neutral-400">
        {t('settings.shipping.carriersLead')}
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 dark:border-neutral-800 dark:bg-neutral-900">
        <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-neutral-600 dark:text-neutral-300">
          {t('settings.shipping.connectCarrierLead')}
        </p>
        <Link
          to="/app/settings/integrations?cat=livraison"
          className="inline-flex h-8 shrink-0 items-center rounded-lg bg-primary px-3 text-[12.5px] font-medium text-white transition hover:opacity-90"
        >
          {t('settings.shipping.connectCarrierCta')}
        </Link>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex h-8 min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-neutral-200 bg-surface-2 px-2 dark:border-neutral-700">
          <Search className="size-3.5 shrink-0 text-neutral-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('apps.search')}
            className="w-full bg-transparent text-[13px] leading-5 font-normal text-neutral-900 outline-none placeholder:text-neutral-400 dark:text-neutral-100"
          />
          {query ? (
            <IconButton
              icon={<X className="size-3.5" />}
              label={t('common.cancel')}
              variant="ghost"
              size="icon-sm"
              onClick={() => setQuery('')}
              className="size-5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
            />
          ) : null}
        </label>
        <FilterSelect className="h-8 max-w-[190px] shrink-0 text-[12px]" aria-label={t('apps.filter.allStatus')} value={status} onValueChange={(value) => setStatus(value as StatusFilter)}>
          <FilterSelectItem value="all">{t('apps.filter.allStatus')}</FilterSelectItem>
          <FilterSelectItem value="connected">{t('apps.filter.connected')}</FilterSelectItem>
          <FilterSelectItem value="idle">{t('apps.filter.idle')}</FilterSelectItem>
          <FilterSelectItem value="soon">{t('apps.filter.soon')}</FilterSelectItem>
        </FilterSelect>
        <FilterSelect className="h-8 max-w-[190px] shrink-0 text-[12px]" aria-label={t('apps.sort.nameAsc')} value={sort} onValueChange={(value) => setSort(value as SortId)}>
          <FilterSelectItem value="nameAsc">{t('apps.sort.nameAsc')}</FilterSelectItem>
          <FilterSelectItem value="nameDesc">{t('apps.sort.nameDesc')}</FilterSelectItem>
        </FilterSelect>
        {hasFilters ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearFilters}
            className="shrink-0 text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
          >
            {t('common.cancel')}
          </Button>
        ) : null}
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="h-[180px] animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-800" />
          ))}
        </div>
      ) : loadError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {loadError}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 px-4 py-16 text-center text-[13px] text-neutral-500 dark:border-neutral-800">
          {t('apps.noMatch')}
        </div>
      ) : (
        <div className="space-y-8">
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
      )}
    </div>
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

function StatusPill({
  tone,
  t,
}: {
  tone: CardTone
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
}) {
  const label =
    tone === 'soon'
      ? t('apps.badge.soon')
      : tone === 'connected'
        ? t('apps.badge.CONNECTED')
        : tone === 'error'
          ? t('apps.badge.ERROR')
          : tone === 'expired'
            ? t('apps.badge.EXPIRED')
            : t('apps.badge.NOT_REQUESTED')
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[11px] font-medium',
        tone === 'connected' && 'bg-green-50 text-green-700',
        tone === 'error' && 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300',
        tone === 'expired' && 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
        tone === 'soon' && 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400',
        tone === 'idle' && 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
      )}
    >
      {label}
    </span>
  )
}
