import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2, RefreshCw, Store } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { DataTable, DataTableCell, DataTableRow, dt as tone, type DataColumn } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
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
import { cn } from '@/lib/utils'

import { FulfillmentAppPage } from './FulfillmentAppPage'
import { ShopifyMerchantFlow } from './ShopifyMerchantFlow'
import { WooCommerceMerchantFlow } from './WooCommerceMerchantFlow'
import { currentAppDateLocale } from '@/lib/date-format'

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

const SHOPIFY_SUBTITLE =
  'Vos commandes et produits Shopify arrivent automatiquement dans After Lead.'

export function AppsDetailPage() {
  const { provider = '' } = useParams()
  const { t } = useI18n()
  const { token, user } = useAuth()
  const manageApps = canManageApps(user)
  const [meta, setMeta] = useState<AppCatalogItem | null>(
    () => peekAppsCatalog()?.find((item) => item.key === provider) ?? null,
  )
  const [rows, setRows] = useState<AppConnectionRow[]>([])
  const [pendingDelete, setPendingDelete] = useState<MerchantConnectionCard | AppConnectionRow | null>(
    null,
  )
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

  const subtitle = isShopify
    ? SHOPIFY_SUBTITLE
    : meta?.description
      ? meta.description
      : null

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
        className="mb-5 inline-flex items-center gap-1.5 text-[13px] text-neutral-500 transition-colors hover:text-neutral-900 dark:hover:text-neutral-100"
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
            <h1 className="text-[20px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              {meta?.displayName ?? provider}
            </h1>
            {meta && !isShopify && meta.category in CATEGORY_KEY ? (
              <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                {t(CATEGORY_KEY[meta.category as keyof typeof CATEGORY_KEY])}
              </span>
            ) : null}
          </div>
          {subtitle ? (
            <p className="mt-0.5 text-[13px] text-neutral-500" title={subtitle}>
              {subtitle}
            </p>
          ) : null}
        </div>
      </header>

      {error ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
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
            <Panel title="Boutique">
              {loadingView || !providerView ? (
                <div className="space-y-3">
                  <div className="h-12 animate-pulse rounded-lg bg-neutral-100 dark:bg-white/10" />
                  <div className="h-10 animate-pulse rounded-lg bg-neutral-100 dark:bg-white/10" />
                  <div className="h-10 animate-pulse rounded-lg bg-neutral-100 dark:bg-white/10" />
                </div>
              ) : (
                <ShopifyMerchantFlow
                  token={token}
                  manageApps={manageApps}
                  view={providerView}
                  onChanged={() => reload({ soft: true })}
                  onError={setError}
                  onDisconnect={setPendingDelete}
                />
              )}
            </Panel>
          ) : null}

          {isWoo && token ? (
            <Panel title="Connexion">
              {loadingRows ? (
                <div className="h-24 animate-pulse rounded-lg bg-neutral-100 dark:bg-white/10" />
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
              <p className="text-[13px] text-neutral-500">Bientôt disponible.</p>
            </Panel>
          ) : null}

          {!isGuided && !meta?.comingSoon ? (
            <Panel title={t('apps.setup')}>
              <p className="text-[13px] text-neutral-500">{t('apps.setupLead')}</p>
            </Panel>
          ) : null}
        </div>

        {showSidePanel ? (
          <div className="min-w-0 space-y-4 overflow-hidden">
            <Panel title={t('apps.connections')} meta={`${rows.length}`} flush>
              {loadingRows ? (
                <div className="flex items-center justify-center gap-2 py-14 text-neutral-500">
                  <Loader2 className="size-4 animate-spin" />
                  {t('common.loading')}
                </div>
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
                        <span className={cn('block truncate text-[12px]', tone.secondary)} title={row.lastSyncAt ? new Date(row.lastSyncAt).toLocaleString(currentAppDateLocale()) : undefined}>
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

      <Dialog open={pendingDelete != null} onOpenChange={(open) => { if (!open) setPendingDelete(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('apps.disconnectTitle')}</DialogTitle>
            <DialogDescription>
              {pendingDelete
                ? isShopify
                  ? `Déconnecter « ${pendingDelete.name || pendingDelete.externalAccountId} » ? Les nouvelles commandes et produits Shopify ne seront plus synchronisés. L’historique After Lead est conservé.`
                  : t('apps.disconnectBody', { name: pendingDelete.name })
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingDelete(null)}>{t('common.cancel')}</Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (!pendingDelete || !token) return
                // Confirmation déjà donnée dans ce dialogue : on force la garde.
                disconnectAppConnection(token, pendingDelete.id, undefined, { force: true })
                  .then(() => {
                    setPendingDelete(null)
                    return reload()
                  })
                  .catch((err: Error) => setError(err.message))
              }}
            >
              {t('apps.disconnect')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
        <h2 className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">{title}</h2>
        {meta != null ? (
          <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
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
        'inline-flex max-w-full truncate whitespace-nowrap rounded-md px-2 py-0.5 text-[12px] font-medium',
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
