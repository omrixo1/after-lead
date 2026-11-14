import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, RefreshCw, Settings2 } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { syncAppConnection } from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  fetchStockSync,
  fetchWarehouses,
  pushStockNow,
  setStockPushEnabled,
  setStockPushLocations,
  type StockSyncRow,
  type WarehouseRow,
} from '@/lib/inventory-api'
import { operationalWarehouses } from '@/lib/wms-warehouse'
import { cn } from '@/lib/utils'
import {
  ProductsEmpty,
  ProductsPageHeader,
  ProductsToast,
} from '@/pages/products/products-new-ui'
import { fmtDate, px, useProductsToast } from '@/pages/products/products-shared'

const HEALTH_KEY: Record<StockSyncRow['health'], MessageKey> = {
  ok: 'products.stockSync.health.ok',
  action_required: 'products.stockSync.health.action',
  pending: 'products.stockSync.health.pending',
  disconnected: 'products.stockSync.health.disconnected',
}

const HEALTH_CLASS: Record<StockSyncRow['health'], string> = {
  ok: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  action_required: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
  pending: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  disconnected: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
}

/**
 * Direction de synchronisation en logos : pastille After Lead (wordmark
 * sur fond noir), connecteur dégradé animé, tuile logo de la boutique.
 * Le sens des tuiles suit le flux réel des données.
 */
function DirectionFlow({ row }: { row: StockSyncRow }) {
  const { t } = useI18n()
  const toAfterLead = row.direction === 'TO_AFTERLEAD'
  const label = toAfterLead
    ? t('products.stockSync.dir.toAfterLead')
    : t('products.stockSync.dir.fromAfterLead')

  const afterLead = (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-neutral-950 p-1.5 shadow-[0_8px_20px_-8px_rgba(252,90,49,0.65)] ring-1 ring-white/15 dark:bg-black">
      <AfterLeadLogo markOnly className="h-3.5 w-auto" />
    </span>
  )
  const shop = (
    <span
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-xl p-1.5 shadow-sm ring-1 ring-neutral-900/10 dark:ring-white/15',
        appLogoBg(row.provider),
      )}
    >
      <img src={appLogoSrc(row.provider)} alt="" className="size-full object-contain" />
    </span>
  )
  const connector = (
    <span className="relative flex w-10 shrink-0 items-center" aria-hidden="true">
      <span className="h-[3px] w-full rounded-full bg-gradient-to-r from-brand-orange via-amber-400 to-emerald-400" />
      <span className="stock-flow-dot absolute left-0 size-[7px] rounded-full bg-brand-orange shadow-[0_0_8px_2px_rgba(252,90,49,0.55)]" />
      <ArrowRight className="absolute -right-1 size-4 text-emerald-500" />
    </span>
  )

  return (
    <span
      className="group inline-flex items-center gap-2 rounded-2xl bg-neutral-50 py-1.5 pe-2 ps-1.5 ring-1 ring-neutral-900/[0.06] transition-shadow hover:shadow-md dark:bg-white/[0.04] dark:ring-white/10"
      role="img"
      aria-label={label}
      title={label}
    >
      {toAfterLead ? shop : afterLead}
      {connector}
      {toAfterLead ? afterLead : shop}
    </span>
  )
}

export function StockSyncPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const manage = canManageApps(user)
  const { toast, showSuccess, showError, dismiss } = useProductsToast()
  const [rows, setRows] = useState<StockSyncRow[]>([])
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const locale = currentAppDateLocale()

  useEffect(() => {
    if (!token) return
    let cancelled = false
    Promise.all([fetchStockSync(token), fetchWarehouses(token).catch(() => [] as WarehouseRow[])])
      .then(([data, whs]) => {
        if (cancelled) return
        setRows(data)
        setWarehouses(operationalWarehouses(whs).filter((w) => !w.archivedAt))
      })
      .catch((e: Error) => {
        if (!cancelled) showError(e.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, showError])

  function replaceRow(updated: StockSyncRow) {
    setRows((prev) => prev.map((r) => (r.connectionId === updated.connectionId ? updated : r)))
  }

  async function togglePush(row: StockSyncRow, enabled: boolean) {
    if (!token) return
    setBusyId(row.connectionId)
    try {
      const updated = await setStockPushEnabled(token, row.connectionId, enabled)
      replaceRow(updated)
      showSuccess(
        enabled ? t('products.stockSync.pushEnabledMsg') : t('products.stockSync.pushDisabledMsg'),
      )
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusyId(null)
    }
  }

  async function saveMapping(row: StockSyncRow, locationId: string, warehouseId: string) {
    if (!token) return
    const mappings = { ...row.locationMappings }
    if (warehouseId) mappings[locationId] = warehouseId
    else delete mappings[locationId]
    setBusyId(row.connectionId)
    try {
      const updated = await setStockPushLocations(token, row.connectionId, mappings)
      replaceRow(updated)
      showSuccess(t('products.stockSync.locationsSaved'))
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusyId(null)
    }
  }

  async function syncNow(row: StockSyncRow) {
    if (!token) return
    setBusyId(row.connectionId)
    try {
      if (!row.isMaster && row.pushEnabled) {
        const res = await pushStockNow(token, row.connectionId)
        if (res.row) replaceRow(res.row)
        showSuccess(t('products.stockSync.pushedMsg'))
      } else {
        const res = await syncAppConnection(token, row.connectionId)
        showSuccess(t('products.stockSync.synced', { count: res.synced }))
        setRows(await fetchStockSync(token))
      }
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className={px.page}>
      <ProductsPageHeader
        title={t('products.stockSync.title')}
        description={t('products.stockSync.subtitle')}
        action={
          <Link
            to="/app/settings/inventaire/source"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-300 bg-surface-2 px-3 text-[13px] font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-600 dark:text-neutral-100 dark:hover:bg-neutral-800"
          >
            <Settings2 className="size-3.5" />
            {t('products.stockSync.openSettings')}
          </Link>
        }
      />

      {loading ? (
        <ProductsEmpty message={t('common.loading')} />
      ) : rows.length === 0 ? (
        <ProductsEmpty message={t('products.stockSync.empty')} />
      ) : (
        <div className={cn(px.card, 'min-h-0 flex-1 overflow-auto')}>
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-surface-2">
              <tr>
                <th className={px.th}>{t('products.stockSync.col.channel')}</th>
                <th className={px.th}>{t('products.stockSync.pushSwitch')}</th>
                <th className={px.th}>{t('products.stockSync.col.direction')}</th>
                <th className={px.th}>{t('products.stockSync.col.state')}</th>
                <th className={px.th}>{t('products.stockSync.col.enabledAt')}</th>
                <th className={px.th}>{t('products.stockSync.col.lastSync')}</th>
                <th className={px.th} aria-label="" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.connectionId} className={px.row}>
                  <td className={px.td}>
                    <span className="flex items-center gap-2.5">
                      <span
                        className={cn(
                          'flex size-8 shrink-0 items-center justify-center rounded-lg p-1',
                          appLogoBg(row.provider),
                        )}
                      >
                        <img src={appLogoSrc(row.provider)} alt="" className="size-full object-contain" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{row.name}</span>
                        {row.account ? (
                          <span className="block truncate text-[12px] text-neutral-500 dark:text-neutral-400">
                            {row.account}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </td>
                  <td className={px.td}>
                    {row.isMaster ? (
                      <span className="block">
                        <span className="inline-flex rounded-full bg-brand-orange/10 px-2 py-0.5 text-[11px] font-medium text-brand-orange">
                          {t('products.stockSync.masterReceives')}
                        </span>
                        <span className="mt-1 block text-[12px] text-neutral-500 dark:text-neutral-400">
                          {t('products.stockSync.masterLocked')}
                        </span>
                      </span>
                    ) : (
                      <span className="block min-w-52">
                        <span className="flex items-center gap-2">
                          <Switch
                            checked={row.pushEnabled}
                            disabled={
                              !manage ||
                              busyId === row.connectionId ||
                              row.pushScopeState === 'needs_reconnect' ||
                              (!row.pushEnabled &&
                                Object.keys(row.locationMappings).length === 0)
                            }
                            onCheckedChange={(v) => void togglePush(row, v)}
                            aria-label={t('products.stockSync.pushSwitch')}
                          />
                          {row.pushScopeState === 'needs_reconnect' ? (
                            <Link
                              to={`/app/settings/integrations/p/${row.provider}`}
                              className="text-[12px] font-medium text-brand-orange hover:underline"
                            >
                              {t('products.stockSync.reconnectToAuthorize')}
                            </Link>
                          ) : null}
                        </span>
                        {row.locations.length ? (
                          <span className="mt-2 block space-y-1.5">
                            <span className="block text-[11px] font-medium uppercase tracking-wide text-neutral-400">
                              {t('products.stockSync.mappingLabel')}
                            </span>
                            {row.locations.map((loc) => (
                              <label key={loc.id} className="flex items-center gap-2 text-[12px]">
                                <span className="w-24 shrink-0 truncate" title={loc.name}>
                                  {loc.name}
                                </span>
                                <select
                                  className="h-7 min-w-0 flex-1 rounded-md border border-neutral-300 bg-surface-2 px-1.5 text-[12px] dark:border-neutral-600"
                                  disabled={!manage || busyId === row.connectionId}
                                  value={row.locationMappings[loc.id] ?? ''}
                                  onChange={(e) =>
                                    void saveMapping(row, loc.id, e.target.value)
                                  }
                                  aria-label={loc.name}
                                >
                                  <option value="">
                                    {t('products.stockSync.mappingPlaceholder')}
                                  </option>
                                  {warehouses.map((w) => (
                                    <option key={w.id} value={w.id}>
                                      {w.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            ))}
                          </span>
                        ) : Object.keys(row.locationMappings).length === 0 ? (
                          <span className="mt-1.5 block text-[12px] text-amber-600 dark:text-amber-300">
                            {t('products.stockSync.mappingRequired')}
                          </span>
                        ) : null}
                      </span>
                    )}
                  </td>
                  <td className={px.td}>
                    <DirectionFlow row={row} />
                    {row.isMaster ? (
                      <span className="ms-2 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                        {t('products.stockSync.master')}
                      </span>
                    ) : null}
                  </td>
                  <td className={px.td}>
                    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', HEALTH_CLASS[row.health])}>
                      {t(HEALTH_KEY[row.health])}
                    </span>
                    {row.lastError ? (
                      <span className="mt-1 block max-w-56 truncate text-[12px] text-red-600 dark:text-red-300" title={row.lastError}>
                        {row.lastError}
                      </span>
                    ) : null}
                    {row.variantErrors.length ? (
                      <span
                        className="mt-1 block max-w-56 truncate text-[12px] text-red-600 dark:text-red-300"
                        title={row.variantErrors.map((e) => e.message).join(' · ')}
                      >
                        {t('products.stockSync.pushErrors')} : {row.variantErrors.length} —{' '}
                        {row.variantErrors[0]?.message}
                      </span>
                    ) : row.pushError ? (
                      <span className="mt-1 block max-w-56 truncate text-[12px] text-red-600 dark:text-red-300" title={row.pushError}>
                        {row.pushError}
                      </span>
                    ) : null}
                  </td>
                  <td className={cn(px.td, 'whitespace-nowrap')}>{fmtDate(row.enabledAt, locale)}</td>
                  <td className={px.td}>
                    <span className="block whitespace-nowrap">{fmtDate(row.lastSyncAt, locale)}</span>
                    <span className="block whitespace-nowrap text-[12px] text-neutral-500 dark:text-neutral-400">
                      {t('products.stockSync.lastWebhook')} : {fmtDate(row.lastWebhookAt, locale)}
                    </span>
                    {!row.isMaster && row.pushEnabled ? (
                      <span className="block whitespace-nowrap text-[12px] text-neutral-500 dark:text-neutral-400">
                        {t('products.stockSync.lastPush')} : {fmtDate(row.lastPushAt, locale)}
                      </span>
                    ) : null}
                  </td>
                  <td className={px.td}>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busyId === row.connectionId || row.connectionStatus !== 'CONNECTED'}
                      onClick={() => void syncNow(row)}
                      loading={busyId === row.connectionId}
                    >
                      <RefreshCw className="size-3.5" />
                      {!row.isMaster && row.pushEnabled
                        ? t('products.stockSync.pushNow')
                        : t('products.stockSync.syncNow')}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ProductsToast toast={toast} onDismiss={dismiss} />
    </div>
  )
}
