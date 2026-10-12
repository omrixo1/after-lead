import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2, Plug, RefreshCw, Store } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { DataTable, DataTableCell, DataTableRow, dt as tone, type DataColumn } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  connectApp,
  disconnectAppConnection,
  fetchAppConnections,
  fetchAppReceipts,
  fetchAppsCatalog,
  fetchShopifyStatus,
  syncAppConnection,
  type AppCatalogItem,
  type AppConnectionRow,
  type ShopifyStatus,
  type WebhookReceiptRow,
} from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

import type { AppsScope } from './AppsCatalogPage'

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
  const [meta, setMeta] = useState<AppCatalogItem | null>(null)
  const [rows, setRows] = useState<AppConnectionRow[]>([])
  const [receipts, setReceipts] = useState<WebhookReceiptRow[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<AppConnectionRow | null>(null)
  const [shopifyStatus, setShopifyStatus] = useState<ShopifyStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({
    name: '',
    externalAccountId: '',
    consumerKey: '',
    consumerSecret: '',
  })

  const base = '/app/apps'
  const effectiveTenant = user?.tenantId || ''
  const logo = appLogoSrc(provider, meta?.logo)
  const logoBg = appLogoBg(provider)
  const showWooForm = provider === 'woocommerce'

  async function reload() {
    if (!token || !provider) return
    setLoading(true)
    setError(null)
    try {
      const catalog = await fetchAppsCatalog(token)
      setMeta(catalog.find((item) => item.key === provider) ?? null)
      const connections = await fetchAppConnections(token, provider)
      setRows(connections)
      if (provider === 'shopify') {
        setShopifyStatus(await fetchShopifyStatus(token))
      } else {
        setShopifyStatus(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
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

  async function onConnectWoo() {
    if (!token || !effectiveTenant) return
    setBusy(true)
    setError(null)
    try {
      await connectApp(token, 'woocommerce', {
        name: form.name || undefined,
        externalAccountId: form.externalAccountId,
        credentials: {
          consumerKey: form.consumerKey,
          consumerSecret: form.consumerSecret,
        },
      })
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setBusy(false)
    }
  }

  const columns: DataColumn[] = [
    { id: 'name', width: '22%', header: t('apps.col.name') },
    { id: 'account', width: '28%', header: t('apps.col.account') },
    { id: 'status', width: '14%', header: t('apps.col.status') },
    { id: 'sync', width: '20%', header: t('apps.col.lastSync') },
    { id: 'orders', width: '8%', header: t('apps.col.orders') },
    { id: 'actions', width: '8%', align: 'end', header: '' },
  ]

  return (
    <section className="mx-auto max-w-6xl px-4 py-6" style={{ fontFamily: 'var(--font-sans)' }}>
      <Link to={base} className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-neutral-500 hover:text-neutral-800">
        <ArrowLeft className="size-3.5" />
        {t('apps.back')}
      </Link>

      <div className="mb-6 flex items-start gap-4">
        <div className={cn('flex size-14 items-center justify-center rounded-2xl', logoBg)}>
          {logo ? <img src={logo} alt="" className="size-9 object-contain" /> : <Store className="size-6" />}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[20px] font-semibold">{meta?.displayName ?? provider}</h2>
          {meta ? (
            <span className="mt-1 inline-block rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] dark:bg-neutral-800">
              {t(CATEGORY_KEY[meta.category])}
            </span>
          ) : null}
          <p className="mt-1.5 max-w-2xl text-[13px] text-neutral-500">{meta?.description}</p>
        </div>
      </div>

      {error ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">{error}</div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <div className="space-y-4">
          {provider === 'shopify' ? (
            <Panel icon={<Store className="size-4" />} title={t('apps.setup')} lead={t('apps.setupLead')}>
              {!shopifyStatus?.registered ? (
                <p className="text-[13px] text-neutral-600">{t('apps.shopifyContact')}</p>
              ) : (
                <div className="space-y-3">
                  <StatusPill
                    status={(shopifyStatus.status as AppConnectionRow['status']) || 'PENDING'}
                    label={t(STATUS_LABEL[(shopifyStatus.status as keyof typeof STATUS_LABEL) || 'PENDING'] || 'apps.status.pending')}
                  />
                  {shopifyStatus.externalAccountId ? (
                    <p className={cn('text-[12px]', tone.nums, tone.secondary)}>{shopifyStatus.externalAccountId}</p>
                  ) : null}
                  {shopifyStatus.lastError ? <p className="text-[12px] text-red-600">{shopifyStatus.lastError}</p> : null}
                  {manageApps && shopifyStatus.installUrl ? (
                    <Button type="button" className="w-full" onClick={() => window.open(shopifyStatus.installUrl!, '_blank', 'noopener,noreferrer')}>
                      {t('apps.installShopify')}
                    </Button>
                  ) : null}
                </div>
              )}
            </Panel>
          ) : null}

          {showWooForm && manageApps ? (
            <Panel icon={<Plug className="size-4" />} title={t('apps.setup')} lead={t('apps.setupLead')}>
              <div className="space-y-3">
                <Field label={t('apps.col.name')}>
                  <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={inputClass} />
                </Field>
                <Field label={t('apps.siteUrl')}>
                  <input value={form.externalAccountId} onChange={(e) => setForm((f) => ({ ...f, externalAccountId: e.target.value }))} className={inputClass} />
                </Field>
                <Field label="Consumer key">
                  <input value={form.consumerKey} onChange={(e) => setForm((f) => ({ ...f, consumerKey: e.target.value }))} className={inputClass} />
                </Field>
                <Field label="Consumer secret">
                  <input type="password" value={form.consumerSecret} onChange={(e) => setForm((f) => ({ ...f, consumerSecret: e.target.value }))} className={inputClass} />
                </Field>
                <Button type="button" className="w-full" disabled={busy || !effectiveTenant || meta?.comingSoon} onClick={() => void onConnectWoo()}>
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <Plug className="size-4" />}
                  {t('apps.connect')}
                </Button>
              </div>
            </Panel>
          ) : null}
        </div>

        <div className="space-y-4">
          <Panel icon={<Store className="size-4" />} title={t('apps.connections')} lead={t('apps.connectionsLead', { count: rows.length })} flush>
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-neutral-500">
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
                              {t('apps.sync')}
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

          <Panel icon={<Store className="size-4" />} title={t('apps.receipts')} flush>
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
                    <DataTableCell><span className={cn('text-[12px]', tone.nums)}>{new Date(row.createdAt).toLocaleString()}</span></DataTableCell>
                    <DataTableCell><span className="truncate text-[12px] text-red-600">{row.lastError ?? '—'}</span></DataTableCell>
                  </DataTableRow>
                ))}
              </DataTable>
            )}
          </Panel>
        </div>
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

const inputClass =
  'h-9 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] outline-none dark:border-neutral-700 dark:bg-neutral-900'

function Panel({
  icon,
  title,
  lead,
  children,
  flush,
}: {
  icon: ReactNode
  title: string
  lead?: string
  children: ReactNode
  flush?: boolean
}) {
  return (
    <div className={cn('overflow-hidden rounded-2xl border', tone.headerLine, tone.surface)}>
      <div className="border-b border-neutral-100 px-4 py-3 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-7 items-center justify-center rounded-lg bg-neutral-100 dark:bg-neutral-800">{icon}</span>
          <div>
            <h3 className="text-[13px] font-semibold">{title}</h3>
            {lead ? <p className="text-[12px] text-neutral-500">{lead}</p> : null}
          </div>
        </div>
      </div>
      <div className={flush ? undefined : 'p-4'}>{children}</div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      {children}
    </label>
  )
}

function StatusPill({ status, label }: { status: AppConnectionRow['status']; label: string }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-md px-2 py-0.5 text-[12px] font-medium',
        status === 'CONNECTED' && 'bg-green-50 text-green-700',
        status === 'PENDING' && 'bg-amber-50 text-amber-700',
        status === 'ERROR' && 'bg-red-50 text-red-700',
        status === 'DISCONNECTED' && 'bg-neutral-100 text-neutral-600',
      )}
    >
      {label}
    </span>
  )
}
