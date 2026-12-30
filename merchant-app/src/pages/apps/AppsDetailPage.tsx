import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft, RefreshCw, Store } from 'lucide-react'
import { Skeleton, SkeletonTable } from '@afterlead/ui'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { DataTable, DataTableCell, DataTableRow, dt as tone, type DataColumn } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { ConfirmModal } from '@/components/ui/dialog'
import {
  deleteAppConnection,
  disconnectAppConnection,
  fetchAppConnections,
  fetchProviderRequest,
  getAppsCatalog,
  peekAppsCatalog,
  syncAppConnection,
  type AppCatalogItem,
  type AppConnectionRow,
  type ConnectionRequestView,
  type MerchantConnectionCard,
} from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

import { FulfillmentAppPage } from './FulfillmentAppPage'
import { ShopifyMerchantFlow } from './ShopifyMerchantFlow'
import { WooCommerceMerchantFlow } from './WooCommerceMerchantFlow'
import { currentAppDateLocale, formatAppDateTime } from '@/lib/date-format'

const STATUS_LABEL = {
  PENDING: 'apps.status.pending',
  CONNECTED: 'apps.status.connected',
  ERROR: 'apps.status.error',
  DISCONNECTED: 'apps.status.disconnected',
} as const

const CATEGORY_KEY = {
  store: 'apps.category.store',
  marketplace: 'apps.category.marketplace',
  sheet: 'apps.category.sheet',
  api: 'apps.category.api',
} as const

export function AppsDetailPage() {
  const { provider = '' } = useParams()
  const { t } = useI18n()
  const { token } = useAuth()
  const qc = useQueryClient()
  const scope = useQueryScope()
  const manageApps = hasUiPermission('settings.brands')
  const [meta, setMeta] = useState<AppCatalogItem | null>(
    () => peekAppsCatalog()?.find((item) => item.key === provider) ?? null,
  )
  const [rows, setRows] = useState<AppConnectionRow[]>([])
  const [pendingDelete, setPendingDelete] = useState<MerchantConnectionCard | AppConnectionRow | null>(
    null,
  )
  const [pendingPurge, setPendingPurge] = useState<MerchantConnectionCard | null>(null)
  const [providerView, setProviderView] = useState<ConnectionRequestView | null>(null)
  const [loadingView, setLoadingView] = useState(true)
  const [loadingRows, setLoadingRows] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const base = '/app/settings/livraison?tab=transporteurs'
  const logo = appLogoSrc(provider, meta?.logo)
  const logoBg = appLogoBg(provider)
  const isShopify = provider === 'shopify'
  const isWoo = provider === 'woocommerce'
  const isGuided = isShopify || isWoo
  /** Shopify : pas de panneau Connexions / receipts — cartes dans le flow. */
  const showSidePanel = !isShopify && (!isGuided || rows.length > 0)

  function reload(opts?: { soft?: boolean }) {
    if (!token || !provider) return
    // Pending / newly connected stores show in the account menu.
    if (isShopify && scope) void qc.invalidateQueries({ queryKey: queryKeys.config.channels(scope) })
    if (!opts?.soft) setError(null)
    if (!opts?.soft) {
      setLoadingView(isGuided)
      setLoadingRows(!isShopify)
    }

    void getAppsCatalog(token)
      .then((catalog) => setMeta(catalog.find((item) => item.key === provider) ?? null))
      .catch(() => {
        /* meta optionnelle si cache déjà présent */
      })

    if (isGuided) {
      void fetchProviderRequest(token, provider)
        .then(setProviderView)
        .catch((err: Error) => {
          if (!opts?.soft) setError(err.message)
        })
        .finally(() => {
          if (!opts?.soft) setLoadingView(false)
        })
    } else {
      setProviderView(null)
      if (!opts?.soft) setLoadingView(false)
    }

    if (!isShopify) {
      void fetchAppConnections(token, provider)
        .then(setRows)
        .catch((err: Error) => {
          if (!isGuided && !opts?.soft) setError(err.message)
        })
        .finally(() => {
          if (!opts?.soft) setLoadingRows(false)
        })
    } else {
      setRows([])
      if (!opts?.soft) setLoadingRows(false)
    }
  }

  useEffect(() => {
    setMeta(peekAppsCatalog()?.find((item) => item.key === provider) ?? null)
    setProviderView(null)
    setRows([])
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, provider])

  const columns: DataColumn[] = [
    { id: 'name', width: '22%', header: t('apps.col.name') },
    { id: 'account', width: '28%', header: t('apps.col.account') },
    { id: 'status', width: '14%', header: t('apps.col.status') },
    { id: 'sync', width: '20%', header: t('apps.col.lastSync') },
    { id: 'orders', width: '8%', header: t('apps.col.orders') },
    { id: 'actions', width: '8%', align: 'end', header: '' },
  ]

  if (meta?.section === 'fulfillment') {
    return <FulfillmentAppPage meta={meta} />
  }

  // Les boutiques (Shopify, WooCommerce…) se gèrent dans Réglages → Canaux.
  if (meta?.section === 'store') {
    return <Navigate to="/app/settings/canaux" replace />
  }

  return (
    <section
      className="mx-auto w-full max-w-[1600px] px-4 py-5 lg:px-6"
      style={{ fontFamily: 'var(--font-sans)' }}
    >
      <Link
        to={base}
        className="mb-5 inline-flex items-center gap-1.5 text-body-md text-neutral-500 transition-colors hover:text-neutral-900 dark:hover:text-neutral-100"
      >
        <ArrowLeft className="size-3.5" />
        {t('settings.shipping.tab.carriers')}
      </Link>

      <header className="mb-5 flex items-center gap-3.5">
        <div className={cn('flex size-14 shrink-0 items-center justify-center rounded-xl', logoBg)}>
          {logo ? <img src={logo} alt="" className="size-8 object-contain" /> : <Store className="size-6" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-chart-value tracking-tight text-neutral-900 dark:text-neutral-100">
              {meta?.displayName ?? provider}
            </h1>
            {meta && !isShopify && meta.category in CATEGORY_KEY ? (
              <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                {t(CATEGORY_KEY[meta.category as keyof typeof CATEGORY_KEY])}
              </span>
            ) : null}
          </div>
        </div>
      </header>

      {error ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-body-md text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : null}

      <div
        className={cn(
          'grid min-w-0 gap-4',
          showSidePanel
            ? 'grid-cols-1 xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)]'
            : 'grid-cols-1',
        )}
      >
        <div className="min-w-0 space-y-4">
          {isShopify && token ? (
            <Panel title={t('apps.flow.panel.store')}>
              {loadingView || !providerView ? (
                <div className="space-y-3">
                  <Skeleton className="h-12 rounded-lg" />
                  <Skeleton className="h-10 rounded-lg" />
                  <Skeleton className="h-10 rounded-lg" />
                </div>
              ) : (
                <ShopifyMerchantFlow
                  token={token}
                  manageApps={manageApps}
                  view={providerView}
                  onChanged={() => reload({ soft: true })}
                  onError={setError}
                  onDisconnect={setPendingDelete}
                  onDelete={setPendingPurge}
                />
              )}
            </Panel>
          ) : null}

          {isWoo && token ? (
            <Panel title={t('apps.flow.panel.connection')}>
              {loadingRows ? (
                <Skeleton className="h-24 rounded-lg" />
              ) : (
                <WooCommerceMerchantFlow
                  token={token}
                  manageApps={manageApps}
                  connected={rows.some((r) => r.status === 'CONNECTED')}
                  onChanged={reload}
                  onError={setError}
                />
              )}
            </Panel>
          ) : null}

          {meta?.comingSoon ? (
            <Panel title={t('apps.setup')}>
              <p className="text-heading-md text-neutral-500">{t('apps.flow.comingSoon')}</p>
            </Panel>
          ) : null}

          {!isGuided && !meta?.comingSoon ? (
            <Panel title={t('apps.setup')}>
              <p className="text-heading-md text-neutral-500">{t('apps.setupLead')}</p>
            </Panel>
          ) : null}
        </div>

        {showSidePanel ? (
          <div className="min-w-0 space-y-4 overflow-hidden">
            <Panel title={t('apps.connections')} meta={`${rows.length}`} flush>
              {loadingRows ? (
                <SkeletonTable rows={4} />
              ) : (
                <DataTable bare columns={columns} label={t('apps.connections')} isEmpty={rows.length === 0} empty={t('apps.noConnections')}>
                  {rows.map((row) => (
                    <DataTableRow key={row.id}>
                      <DataTableCell>
                        <span className="block truncate font-medium" title={row.name}>
                          {row.name}
                        </span>
                      </DataTableCell>
                      <DataTableCell>
                        <span className={cn('truncate', tone.nums)}>{row.externalAccountId}</span>
                      </DataTableCell>
                      <DataTableCell>
                        <StatusPill status={row.status} label={t(STATUS_LABEL[row.status])} />
                      </DataTableCell>
                      <DataTableCell>
                        <span className={cn('block truncate text-body-sm', tone.secondary)} title={row.lastSyncAt ? formatAppDateTime(row.lastSyncAt) : undefined}>
                          {row.lastSyncAt
                            ? new Date(row.lastSyncAt).toLocaleString(currentAppDateLocale(), {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—'}
                        </span>
                      </DataTableCell>
                      <DataTableCell>
                        <span className={tone.nums}>{row._count?.orders ?? 0}</span>
                      </DataTableCell>
                      <DataTableCell align="end">
                        {manageApps ? (
                          <div className="flex justify-end gap-1">
                            {row.status !== 'PENDING' ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                aria-label={t('apps.flow.shopify.syncNow')}
                                title={t('apps.flow.shopify.syncNow')}
                                onClick={() => {
                                  setBusy(true)
                                  syncAppConnection(token!, row.id)
                                    .then(() => reload())
                                    .catch((err: Error) => setError(err.message))
                                    .finally(() => setBusy(false))
                                }}
                              >
                                <RefreshCw className="size-3.5" />
                              </Button>
                            ) : null}
                            <Button type="button" variant="destructive" size="sm" onClick={() => setPendingDelete(row)}>
                              {t('apps.disconnect')}
                            </Button>
                          </div>
                        ) : null}
                      </DataTableCell>
                    </DataTableRow>
                  ))}
                </DataTable>
              )}
            </Panel>
          </div>
        ) : null}
      </div>

      <ConfirmModal
        open={pendingDelete != null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null)
        }}
        title={t('apps.disconnectTitle')}
        description={
          pendingDelete
            ? isShopify
              ? t('apps.flow.disconnectShopifyBody', {
                  name: pendingDelete.name || pendingDelete.externalAccountId,
                })
              : t('apps.disconnectBody', { name: pendingDelete.name })
            : undefined
        }
        confirmLabel={t('apps.disconnect')}
        cancelLabel={t('common.cancel')}
        tone="danger"
        onConfirm={() => {
          if (!pendingDelete || !token) return
          // Confirmation déjà donnée dans ce dialogue : on force la garde.
          disconnectAppConnection(token, pendingDelete.id, undefined, { force: true })
            .then(() => {
              setPendingDelete(null)
              return reload()
            })
            .catch((err: Error) => setError(err.message))
        }}
      />
      <ConfirmModal
        open={pendingPurge != null}
        onOpenChange={(open) => {
          if (!open) setPendingPurge(null)
        }}
        title={t('apps.flow.shopify.delete')}
        description={
          pendingPurge
            ? t('apps.flow.shopify.deleteBody', {
                name: pendingPurge.name || pendingPurge.externalAccountId,
              })
            : undefined
        }
        confirmLabel={t('apps.flow.shopify.delete')}
        cancelLabel={t('common.cancel')}
        tone="danger"
        onConfirm={() => {
          if (!pendingPurge || !token) return
          deleteAppConnection(token, pendingPurge.id)
            .then(() => {
              setPendingPurge(null)
              return reload()
            })
            .catch((err: Error) => setError(err.message))
        }}
      />
    </section>
  )
}

function Panel({
  title,
  meta,
  children,
  flush,
}: {
  title: string
  meta?: string
  children: ReactNode
  flush?: boolean
}) {
  return (
    <div className={cn('min-w-0 overflow-hidden rounded-xl border', tone.headerLine, tone.surface)}>
      <div className="flex items-center justify-between gap-2 border-b border-neutral-100 px-4 py-2.5 dark:border-white/[0.06]">
        <h2 className="text-heading-md text-neutral-900 dark:text-neutral-100">{title}</h2>
        {meta != null ? (
          <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-body-xs tabular-nums text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
            {meta}
          </span>
        ) : null}
      </div>
      <div className={cn('min-w-0', flush ? undefined : 'p-4')}>{children}</div>
    </div>
  )
}

function StatusPill({ status, label }: { status: AppConnectionRow['status']; label: string }) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full truncate whitespace-nowrap rounded-md px-2 py-0.5 text-body-sm',
        status === 'CONNECTED' && 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
        status === 'PENDING' && 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
        status === 'ERROR' && 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300',
        status === 'DISCONNECTED' && 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
      )}
      title={label}
    >
      {label}
    </span>
  )
}
