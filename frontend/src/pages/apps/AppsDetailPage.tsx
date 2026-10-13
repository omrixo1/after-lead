import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2, RefreshCw, Store } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { DataTable, DataTableCell, DataTableRow, dt as tone, type DataColumn } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  disconnectAppConnection,
  fetchAppConnections,
  fetchAppReceipts,
  fetchProviderRequest,
  getAppsCatalog,
  peekAppsCatalog,
  syncAppConnection,
  type AppCatalogItem,
  type AppConnectionRow,
  type ConnectionRequestView,
  type WebhookReceiptRow,
} from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

import type { AppsScope } from './AppsCatalogPage'
import { ShopifyMerchantFlow } from './ShopifyMerchantFlow'
import { WooCommerceMerchantFlow } from './WooCommerceMerchantFlow'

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

export function AppsDetailPage({ scope: _scope }: { scope: AppsScope }) {
  const { provider = '' } = useParams()
  const { t } = useI18n()
  const { token, user } = useAuth()
  const manageApps = canManageApps(user)
  const [meta, setMeta] = useState<AppCatalogItem | null>(
    () => peekAppsCatalog()?.find((item) => item.key === provider) ?? null,
  )
  const [rows, setRows] = useState<AppConnectionRow[]>([])
  const [receipts, setReceipts] = useState<WebhookReceiptRow[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<AppConnectionRow | null>(null)
  const [providerView, setProviderView] = useState<ConnectionRequestView | null>(null)
  const [loadingView, setLoadingView] = useState(true)
  const [loadingRows, setLoadingRows] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const base = '/app/apps'
  const logo = appLogoSrc(provider, meta?.logo)
  const logoBg = appLogoBg(provider)
  const isGuided = provider === 'shopify' || provider === 'woocommerce'
  const showSidePanel = !isGuided || rows.length > 0 || providerView?.state === 'CONNECTED'

  function reload() {
    if (!token || !provider) return
    setError(null)
    setLoadingView(isGuided)
    setLoadingRows(true)

    void getAppsCatalog(token)
      .then((catalog) => setMeta(catalog.find((item) => item.key === provider) ?? null))
      .catch(() => {
        /* meta optionnelle si cache déjà présent */
      })

    if (isGuided) {
      void fetchProviderRequest(token, provider)
        .then(setProviderView)
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoadingView(false))
    } else {
      setProviderView(null)
      setLoadingView(false)
    }

    void fetchAppConnections(token, provider)
      .then(setRows)
      .catch((err: Error) => {
        if (!isGuided) setError(err.message)
      })
      .finally(() => setLoadingRows(false))
  }

  useEffect(() => {
    setMeta(peekAppsCatalog()?.find((item) => item.key === provider) ?? null)
    setProviderView(null)
    setRows([])
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, provider])

  useEffect(() => {
    if (!token || !selectedId) {
      setReceipts([])
      return
    }
    fetchAppReceipts(token, selectedId)
      .then(setReceipts)
      .catch(() => setReceipts([]))
  }, [token, selectedId])

  const columns: DataColumn[] = [
    { id: 'name', width: '22%', header: t('apps.col.name') },
    { id: 'account', width: '28%', header: t('apps.col.account') },
    { id: 'status', width: '14%', header: t('apps.col.status') },
    { id: 'sync', width: '20%', header: t('apps.col.lastSync') },
    { id: 'orders', width: '8%', header: t('apps.col.orders') },
    { id: 'actions', width: '8%', align: 'end', header: '' },
  ]

  return (
    <section className="mx-auto max-w-5xl px-4 py-5" style={{ fontFamily: 'var(--font-sans)' }}>
      <Link
        to={base}
        className="mb-5 inline-flex items-center gap-1.5 text-[13px] text-neutral-500 transition-colors hover:text-neutral-900 dark:hover:text-neutral-100"
      >
        <ArrowLeft className="size-3.5" />
        {t('apps.back')}
      </Link>

      <header className="mb-5 flex items-center gap-3.5">
        <div className={cn('flex size-12 shrink-0 items-center justify-center rounded-xl', logoBg)}>
          {logo ? <img src={logo} alt="" className="size-7 object-contain" /> : <Store className="size-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[18px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
              {meta?.displayName ?? provider}
            </h1>
            {meta ? (
              <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                {t(CATEGORY_KEY[meta.category])}
              </span>
            ) : null}
          </div>
          {meta?.description ? (
            <p className="mt-0.5 truncate text-[13px] text-neutral-500" title={meta.description}>
              {meta.description}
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
          'grid gap-4',
          showSidePanel ? 'xl:grid-cols-[minmax(0,400px)_minmax(0,1fr)]' : 'mx-auto max-w-md',
        )}
      >
        <div className="space-y-4">
          {provider === 'shopify' && token ? (
            <Panel title="Connexion">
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
                  onChanged={reload}
                  onError={setError}
                  onDisconnect={setPendingDelete}
                />
              )}
            </Panel>
          ) : null}

          {provider === 'woocommerce' && token ? (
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
          <div className="space-y-4">
            <Panel title={t('apps.connections')} meta={`${rows.length}`} flush>
              {loadingRows ? (
                <div className="flex items-center justify-center gap-2 py-14 text-neutral-500">
                  <Loader2 className="size-4 animate-spin" />
                  {t('common.loading')}
                </div>
              ) : (
                <DataTable bare columns={columns} label={t('apps.connections')} isEmpty={rows.length === 0} empty={t('apps.noConnections')}>
                  {rows.map((row) => (
                    <DataTableRow key={row.id} selected={selectedId === row.id} onOpen={() => setSelectedId(row.id)}>
                      <DataTableCell><span className="font-medium">{row.name}</span></DataTableCell>
                      <DataTableCell><span className={cn('truncate', tone.nums)}>{row.externalAccountId}</span></DataTableCell>
                      <DataTableCell>
                        <StatusPill status={row.status} label={t(STATUS_LABEL[row.status])} />
                      </DataTableCell>
                      <DataTableCell>
                        <span className={cn('text-[12px]', tone.secondary)}>
                          {row.lastSyncAt ? new Date(row.lastSyncAt).toLocaleString() : '—'}
                        </span>
                      </DataTableCell>
                      <DataTableCell><span className={tone.nums}>{row._count?.orders ?? 0}</span></DataTableCell>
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

            {selectedId || !isGuided ? (
              <Panel title={t('apps.receipts')} flush>
                {!selectedId ? (
                  <p className="px-4 py-10 text-center text-[13px] text-neutral-500">{t('apps.selectConnection')}</p>
                ) : (
                  <DataTable
                    bare
                    columns={[
                      { id: 'topic', width: '30%', header: t('apps.col.topic') },
                      { id: 'status', width: '20%', header: t('apps.col.status') },
                      { id: 'time', width: '30%', header: t('apps.col.time') },
                      { id: 'error', width: '20%', header: t('apps.col.error') },
                    ]}
                    label={t('apps.receipts')}
                    isEmpty={receipts.length === 0}
                    empty={t('apps.noReceipts')}
                  >
                    {receipts.map((row) => (
                      <DataTableRow key={row.id}>
                        <DataTableCell>{row.topic}</DataTableCell>
                        <DataTableCell>{row.status}</DataTableCell>
                        <DataTableCell>
                          <span className={cn('text-[12px]', tone.nums)}>{new Date(row.createdAt).toLocaleString()}</span>
                        </DataTableCell>
                        <DataTableCell>
                          <span className="truncate text-[12px] text-red-600">{row.lastError ?? '—'}</span>
                        </DataTableCell>
                      </DataTableRow>
                    ))}
                  </DataTable>
                )}
              </Panel>
            ) : null}
          </div>
        ) : null}
      </div>

      <Dialog open={pendingDelete != null} onOpenChange={(open) => { if (!open) setPendingDelete(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('apps.disconnectTitle')}</DialogTitle>
            <DialogDescription>{pendingDelete ? t('apps.disconnectBody', { name: pendingDelete.name }) : ''}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingDelete(null)}>{t('common.cancel')}</Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (!pendingDelete || !token) return
                disconnectAppConnection(token, pendingDelete.id)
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
    <div className={cn('overflow-hidden rounded-xl border', tone.headerLine, tone.surface)}>
      <div className="flex items-center justify-between gap-2 border-b border-neutral-100 px-4 py-2.5 dark:border-white/[0.06]">
        <h2 className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">{title}</h2>
        {meta != null ? (
          <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
            {meta}
          </span>
        ) : null}
      </div>
      <div className={flush ? undefined : 'p-4'}>{children}</div>
    </div>
  )
}

function StatusPill({ status, label }: { status: AppConnectionRow['status']; label: string }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-md px-2 py-0.5 text-[12px] font-medium',
        status === 'CONNECTED' && 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
        status === 'PENDING' && 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
        status === 'ERROR' && 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300',
        status === 'DISCONNECTED' && 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
      )}
    >
      {label}
    </span>
  )
}
