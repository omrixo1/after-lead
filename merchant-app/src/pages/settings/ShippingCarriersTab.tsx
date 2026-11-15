import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  getAppsCatalog,
  type AppCatalogItem,
  type CatalogConnectionBadge,
} from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { formatAppDateTime } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  useConnectionStatesQuery,
  useUnifiedConnectionsQuery,
} from '@/lib/integrations-queries'
import {
  fetchCarrierAccounts,
  patchShippingSettings,
  type CarrierAccount,
} from '@/lib/shipping-api'
import { useInvalidateConfig, useShippingSettingsQuery } from '@/lib/config-queries'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { FilterSelect, FilterSelectItem } from '@afterlead/ui'
import { isApiDown } from '@/lib/api-reachability'
import { ApiError, NETWORK_ERROR_STATUS } from '@/lib/api'

type CardTone = 'connected' | 'idle' | 'error' | 'expired'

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

function toneOf(_app: AppCatalogItem, badge: CatalogConnectionBadge | undefined): CardTone {
  if (!badge || badge.count === 0) return 'idle'
  if (badge.state === 'ERROR') return 'error'
  if (badge.state === 'EXPIRED') return 'expired'
  if (badge.state === 'CONNECTED') return 'connected'
  return badge.count > 0 ? 'connected' : 'idle'
}

function isQuietError(err: unknown): boolean {
  if (isApiDown()) return true
  if (err instanceof ApiError) {
    return err.status === NETWORK_ERROR_STATUS || err.status === 502 || err.status === 503
  }
  return false
}

/**
 * Onglet « Transporteurs » — sections claires, statut réel, défaut + règles.
 */
export function ShippingCarriersTab() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const canManage = user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'
  const statesQ = useConnectionStatesQuery(token, scope)
  const unifiedQ = useUnifiedConnectionsQuery(token, scope)
  const shippingQ = useShippingSettingsQuery(token, scope)
  const invalidateConfig = useInvalidateConfig()

  const [items, setItems] = useState<AppCatalogItem[]>([])
  const [accounts, setAccounts] = useState<CarrierAccount[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [accountsError, setAccountsError] = useState<string | null>(null)
  const [savingDefault, setSavingDefault] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    setCatalogLoading(true)
    Promise.all([getAppsCatalog(token), fetchCarrierAccounts(token)])
      .then(([rows, acc]) => {
        if (cancelled) return
        setItems(rows)
        setAccounts(acc.items)
        setAccountsError(null)
        setCatalogLoading(false)
      })
      .catch((err: Error) => {
        if (cancelled) return
        if (!isQuietError(err)) setAccountsError(err.message)
        setCatalogLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const states = statesQ.data
  const loading = catalogLoading || statesQ.isLoading || shippingQ.isLoading
  const loadError =
    (!isQuietError(accountsError) && accountsError) ||
    (statesQ.error && !isQuietError(statesQ.error)
      ? statesQ.error instanceof Error
        ? statesQ.error.message
        : t('common.error')
      : null)

  const activeApps = useMemo(() => {
    return items.filter((app) => {
      if (HIDDEN_KEYS.has(app.key)) return false
      if (app.comingSoon) return false
      if (app.section !== 'fulfillment' && app.category !== 'carrier' && app.category !== 'fulfillment') {
        return false
      }
      return true
    })
  }, [items])

  const carriers = activeApps.filter((app) => (app.group ?? 'carrier') === 'carrier')
  const centers = activeApps.filter((app) => app.group === 'center')
  const internal = activeApps.filter((app) => app.group === 'internal')

  const connectedAny = activeApps.some((app) => {
    const tone = toneOf(app, states?.[app.key])
    return tone === 'connected' || tone === 'error' || tone === 'expired'
  })

  const usedByByProvider = useMemo(() => {
    const map = new Map<string, Array<{ kind: string; label: string }>>()
    for (const row of unifiedQ.data ?? []) {
      const prev = map.get(row.provider) ?? []
      map.set(row.provider, [...prev, ...row.usedBy])
    }
    return map
  }, [unifiedQ.data])

  const defaultId = shippingQ.data?.defaultCarrierAccountId ?? null
  const warehouseRules = useMemo(
    () => accounts.filter((a) => a.active && a.warehouseId && a.warehouseName),
    [accounts],
  )

  async function setDefaultCarrier(accountId: string | null) {
    if (!token || !canManage) return
    setSavingDefault(true)
    try {
      await patchShippingSettings(token, { defaultCarrierAccountId: accountId })
      if (scope) await invalidateConfig(scope)
    } catch (err) {
      if (!isQuietError(err)) {
        setAccountsError(err instanceof Error ? err.message : t('common.error'))
      }
    } finally {
      setSavingDefault(false)
    }
  }

  function usageLines(app: AppCatalogItem, badge: CatalogConnectionBadge | undefined): string[] {
    const lines: string[] = []
    const used = usedByByProvider.get(app.key) ?? []
    for (const u of used) {
      if (u.kind === 'default_carrier') lines.push(t('settings.integrations.usedBy.default_carrier'))
      else if (u.kind === 'warehouse') {
        lines.push(`${t('settings.integrations.usedBy.warehouse')} : ${u.label}`)
      } else if (u.kind === 'fulfillment') {
        lines.push(`${t('settings.integrations.usedBy.fulfillment')} : ${u.label}`)
      } else if (u.label) lines.push(u.label)
    }
    const acc = accounts.filter((a) => a.carrierKey === app.key && a.active)
    if (acc.some((a) => a.isDefault || a.id === defaultId)) {
      if (!lines.some((l) => l === t('settings.integrations.usedBy.default_carrier'))) {
        lines.unshift(t('settings.integrations.usedBy.default_carrier'))
      }
    }
    if (badge?.lastSyncAt) {
      lines.push(
        t('settings.shipping.carriers.lastSync', {
          when: formatAppDateTime(badge.lastSyncAt),
        }),
      )
    }
    return [...new Set(lines)]
  }

  function renderCard(app: AppCatalogItem) {
    const badge = states?.[app.key]
    const cardTone = toneOf(app, badge)
    const logo = appLogoSrc(app.key, app.logo)
    const logoBg = appLogoBg(app.key)
    const connected = cardTone === 'connected' || cardTone === 'error' || cardTone === 'expired'
    const cta = connected
      ? t('settings.shipping.carriers.configure')
      : t('apps.connect')
    const href = connected
      ? `${DETAIL_BASE}/${app.key}`
      : `/app/settings/integrations/p/${app.key}`
    const usage = usageLines(app, badge)

    return (
      <div
        key={app.key}
        className="flex h-full flex-col overflow-hidden rounded-2xl border border-neutral-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:border-neutral-800 dark:bg-neutral-800 dark:shadow-none"
      >
        <div className="flex items-start justify-between gap-3">
          <span
            style={app.key === 'shipper' ? { backgroundColor: '#7ddb40' } : undefined}
            className={cn(
              'inline-flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-black/5 dark:border-white/10',
              app.key === 'shipper' ? '' : cn('p-2.5', logoBg, 'dark:bg-neutral-900'),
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
          {usage.length ? (
            <ul className="mt-2 space-y-0.5 text-[12.5px] leading-[18px] text-neutral-500 dark:text-neutral-400">
              {usage.map((line) => (
                <li key={line} className="truncate">
                  {line}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[12.5px] text-neutral-500 dark:text-neutral-400">
              {app.description}
            </p>
          )}
        </div>
        <Button asChild size="sm" className="mt-4 w-full">
          <Link to={href}>{cta}</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      {loadError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {loadError}
        </div>
      ) : null}

      {/* Top: default carrier + warehouse rules */}
      <section className="space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50/80 p-4 dark:border-neutral-800 dark:bg-neutral-900/40">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-[220px] flex-1 space-y-1">
            <span className="text-[12px] font-medium text-neutral-600 dark:text-neutral-300">
              {t('settings.shipping.carriers.defaultLabel')}
            </span>
            <FilterSelect
              value={defaultId ?? '__none__'}
              onValueChange={(v) => void setDefaultCarrier(v === '__none__' ? null : v)}
              disabled={!canManage || savingDefault || accounts.length === 0}
              className="h-9 w-full bg-white dark:bg-neutral-950"
              aria-label={t('settings.shipping.carriers.defaultLabel')}
            >
              <FilterSelectItem value="__none__">
                {t('settings.shipping.carriers.defaultNone')}
              </FilterSelectItem>
              {accounts
                .filter((a) => a.active)
                .map((a) => (
                  <FilterSelectItem key={a.id} value={a.id}>
                    {a.name || a.displayName}
                    {a.warehouseName ? ` · ${a.warehouseName}` : ''}
                  </FilterSelectItem>
                ))}
            </FilterSelect>
          </label>
        </div>
        <div>
          <p className="mb-2 text-[12px] font-medium text-neutral-600 dark:text-neutral-300">
            {t('settings.shipping.carriers.rulesTitle')}
          </p>
          {warehouseRules.length === 0 ? (
            <p className="text-[12.5px] text-neutral-500">{t('settings.shipping.carriers.rulesEmpty')}</p>
          ) : (
            <ul className="space-y-1.5">
              {warehouseRules.map((r) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px] dark:border-neutral-800 dark:bg-neutral-950"
                >
                  <span className="font-medium text-neutral-800 dark:text-neutral-100">
                    {r.warehouseName}
                  </span>
                  <span className="text-neutral-400">→</span>
                  <span className="text-neutral-700 dark:text-neutral-200">
                    {r.name || r.displayName}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1.5 text-[11.5px] text-neutral-400">
            {t('settings.shipping.carriers.rulesHint')}
          </p>
        </div>
      </section>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div
              key={i}
              className="h-[200px] animate-pulse rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-800"
            />
          ))}
        </div>
      ) : !connectedAny ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 px-4 py-14 text-center dark:border-neutral-800">
          <p className="text-[13px] text-neutral-500">{t('settings.shipping.carriers.empty')}</p>
          <Button asChild size="sm" className="mt-4">
            <Link to="/app/settings/integrations?cat=livraison">
              <Plus className="size-3.5" />
              {t('settings.shipping.connectCarrierCta')}
            </Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-8">
          {carriers.length > 0 ? (
            <CatalogGroup title={t('apps.group.carriers')} count={carriers.length}>
              {carriers.map(renderCard)}
            </CatalogGroup>
          ) : null}
          {centers.length > 0 ? (
            <CatalogGroup title={t('apps.group.centers')} count={centers.length}>
              {centers.map(renderCard)}
            </CatalogGroup>
          ) : null}
          {internal.length > 0 ? (
            <CatalogGroup title={t('apps.group.internal')} count={internal.length}>
              {internal.map(renderCard)}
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
    tone === 'connected'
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
        tone === 'idle' && 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
      )}
    >
      {label}
    </span>
  )
}
