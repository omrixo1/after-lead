import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { SkeletonTable, SkeletonText, FilterSelect, FilterSelectItem } from '@afterlead/ui'
import { ArrowLeft, Copy, Plug, RefreshCw, RotateCcw, Stethoscope, Store, Webhook } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { usePageLocationDetail } from '@/components/layout/page-location-detail'
import { DataTable, DataTableCell, DataTableRow, dt as tone, dtFont, type DataColumn } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { ConfirmModal, Dialog, ModalBody, ModalContent, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import {
  connectApp,
  diagnoseShopifyWebhooks,
  disconnectAppConnection,
  fetchAppConnections,
  fetchAppReceipts,
  fetchAppsCatalog,
  fetchAppTenants,
  fetchConnectionInstallUrl,
  fetchConnectionWebhooks,
  fetchShopifyStatus,
  reauthorizeShopifyConnection,
  reregisterConnectionWebhooks,
  retryAppReceipt,
  syncAppConnection,
  type AppCatalogItem,
  type AppConnectionRow,
  type ShopifyStatus,
  type ShopifyWebhooksCheck,
  type ShopifyWebhooksReregister,
  type WebhookDiagnoseCheck,
  type WebhookReceiptRow,
} from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { apiTextOr } from '@/lib/api-text'
import { useI18n, getAppLocale } from '@/lib/i18n'
import { cn } from '@/lib/utils'

import type { AppsScope } from './AppsCatalogPage'
import { ShopifyConnectPanel } from './ShopifyConnectPanel'
import { formatDateTime, shopifyUserFacingError } from '@afterlead/shared'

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

export function AppsDetailPage({ scope }: { scope: AppsScope }) {
  const { provider = '' } = useParams()
  const { t, locale } = useI18n()
  const { token, user } = useAuth()
  const [meta, setMeta] = useState<AppCatalogItem | null>(null)
  usePageLocationDetail(meta?.displayName ?? null)
  const [tenantId, setTenantId] = useState('')
  const [tenants, setTenants] = useState<Array<{ id: string; name: string; slug: string }>>([])
  const [rows, setRows] = useState<AppConnectionRow[]>([])
  const [receipts, setReceipts] = useState<WebhookReceiptRow[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<AppConnectionRow | null>(null)
  const [webhookCheckRow, setWebhookCheckRow] = useState<AppConnectionRow | null>(null)
  const [webhookCheck, setWebhookCheck] = useState<ShopifyWebhooksCheck | null>(null)
  const [webhookReregister, setWebhookReregister] = useState<ShopifyWebhooksReregister | null>(null)
  const [webhookBusy, setWebhookBusy] = useState(false)
  const [diagnoseBusy, setDiagnoseBusy] = useState(false)
  const [diagnoseChecks, setDiagnoseChecks] = useState<WebhookDiagnoseCheck[] | null>(null)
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

  const isPlatform = scope === 'platform'
  const base = '/integrations'
  const effectiveTenant = isPlatform ? tenantId || user?.tenantId || '' : user?.tenantId || tenantId
  const tenantHint = isPlatform ? effectiveTenant || undefined : user?.tenantId ? undefined : effectiveTenant
  const logo = appLogoSrc(provider, meta?.logo)
  const logoBg = appLogoBg(provider)
  const showShopifyPlatformForm = isPlatform && provider === 'shopify'
  const showWooForm = provider === 'woocommerce'

  async function reload() {
    if (!token || !provider) return
    setLoading(true)
    setError(null)
    try {
      const catalog = await fetchAppsCatalog(token)
      setMeta(catalog.find((item) => item.key === provider) ?? null)
      let tid = user?.tenantId || tenantId
      if (isPlatform) {
        const list = await fetchAppTenants(token)
        setTenants(list)
        if (!tid && list[0]) {
          tid = list[0].id
          setTenantId(list[0].id)
        }
      }
      if (tid) {
        const connections = await fetchAppConnections(token, provider, isPlatform ? tid : user?.tenantId ? undefined : tid)
        setRows(connections)
      }
      if (provider === 'shopify') {
        const status = await fetchShopifyStatus(token, isPlatform ? tid : user?.tenantId ? undefined : tid)
        setShopifyStatus(status)
      } else {
        setShopifyStatus(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, provider, tenantId, scope])

  useEffect(() => {
    if (!token || !selectedId || !effectiveTenant) {
      setReceipts([])
      return
    }
    fetchAppReceipts(token, selectedId, tenantHint)
      .then(setReceipts)
      .catch(() => setReceipts([]))
  }, [token, selectedId, effectiveTenant, tenantHint])

  const columns: DataColumn[] = [
    { id: 'name', width: '22%', header: t('apps.col.name') },
    { id: 'account', width: '28%', header: t('apps.col.account') },
    { id: 'status', width: '14%', header: t('apps.col.status') },
    { id: 'sync', width: '16%', header: t('apps.col.lastSync') },
    { id: 'orders', width: '10%', header: t('apps.col.orders') },
    { id: 'actions', width: '200px', align: 'end', header: t('orders.actions') },
  ]

  async function onConnectWoo() {
    if (!token || !meta || !effectiveTenant) return
    setBusy(true)
    setError(null)
    try {
      await connectApp(token, provider, {
        tenantId: user?.tenantId ? undefined : effectiveTenant,
        name: form.name || undefined,
        externalAccountId: form.externalAccountId,
        credentials: {
          siteUrl: form.externalAccountId,
          consumerKey: form.consumerKey,
          consumerSecret: form.consumerSecret,
        },
      })
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function copyInstallLink(connectionId: string) {
    if (!token) return
    setBusy(true)
    try {
      const { installUrl } = await fetchConnectionInstallUrl(token, connectionId, tenantHint)
      await navigator.clipboard.writeText(installUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={cn('min-h-full bg-[#f7f7f7] px-4 py-3 antialiased dark:bg-[#1a1a1a]', tone.primary)} style={dtFont}>
      <Link
        to={base}
        className="mb-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
      >
        <ArrowLeft className="size-3.5" />
        {t('apps.back')}
      </Link>

      {/* Header */}
      <div className={cn('mb-4 overflow-hidden rounded-2xl border', tone.headerLine, tone.surface)}>
        <div className="flex flex-wrap items-start gap-4 p-5">
          <span
            className={cn(
              'inline-flex size-16 shrink-0 items-center justify-center rounded-2xl border border-black/5 p-3 dark:border-white/10',
              logoBg,
              'dark:bg-neutral-900',
            )}
          >
            <img src={logo} alt="" className="size-full object-contain" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[20px] font-semibold leading-6 tracking-tight">{meta?.displayName ?? provider}</h2>
              {meta ? (
                <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                  {t(CATEGORY_KEY[meta.category])}
                </span>
              ) : null}
              {meta?.comingSoon ? (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                  {t('apps.soon')}
                </span>
              ) : null}
            </div>
            <p className="mt-1.5 max-w-2xl text-[13px] leading-5 text-neutral-500">{meta?.description}</p>
          </div>
          {isPlatform ? (
            <label className="flex w-full max-w-[240px] flex-col gap-1 text-[11px] font-medium uppercase tracking-wide text-neutral-400 sm:ms-auto">
              {t('apps.tenant')}
              <FilterSelect
                value={tenantId}
                onValueChange={(next) => setTenantId(next)}
                className="h-9 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] font-normal normal-case tracking-normal text-neutral-900 outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100"
              >
                {tenants.map((row) => (
                  <FilterSelectItem key={row.id} value={row.id}>{row.name}</FilterSelectItem>
                ))}
              </FilterSelect>
            </label>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        {/* Setup column */}
        <div className="space-y-4">
          {!isPlatform && provider === 'shopify' ? (
            <Panel icon={<Store className="size-4" />} title={t('apps.setup')} lead={t('apps.setupLead')}>
              {!shopifyStatus?.registered ? (
                <p className="text-[13px] leading-5 text-neutral-600 dark:text-neutral-300">{t('apps.shopifyContact')}</p>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill
                      status={(shopifyStatus.status as AppConnectionRow['status']) || 'PENDING'}
                      label={t(STATUS_LABEL[(shopifyStatus.status as keyof typeof STATUS_LABEL) || 'PENDING'] || 'apps.status.pending')}
                    />
                    {shopifyStatus.externalAccountId ? (
                      <span className={cn('text-[12px]', tone.nums, tone.secondary)}>{shopifyStatus.externalAccountId}</span>
                    ) : null}
                  </div>
                  {shopifyStatus.lastError ? (
                    <p className="text-[12px] text-red-600">
                      {shopifyUserFacingError(shopifyStatus.lastError, t('apps.shopify.pcdWebhookFix'))}
                    </p>
                  ) : null}
                  {shopifyStatus.installUrl ? (
                    <Button type="button" className="w-full" onClick={() => window.open(shopifyStatus.installUrl!, '_blank', 'noopener,noreferrer')}>
                      {t('apps.installShopify')}
                    </Button>
                  ) : null}
                </div>
              )}
            </Panel>
          ) : null}

          {showShopifyPlatformForm && token && effectiveTenant ? (
            <Panel icon={<Plug className="size-4" />} title={t('apps.setup')} lead={t('apps.setupLead')}>
              <ShopifyConnectPanel
                token={token}
                tenantId={effectiveTenant}
                onConnected={() => void reload()}
                onError={(message) => setError(message || null)}
              />
            </Panel>
          ) : null}

          {showWooForm ? (
            <Panel icon={<Plug className="size-4" />} title={t('apps.setup')} lead={t('apps.setupLead')}>
              <div className="space-y-4">
                <Field label={t('apps.col.name')}>
                  <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={inputClass} placeholder={meta?.displayName} />
                </Field>
                <Field label={t('apps.siteUrl')}>
                  <input
                    value={form.externalAccountId}
                    onChange={(e) => setForm((f) => ({ ...f, externalAccountId: e.target.value }))}
                    className={inputClass}
                    placeholder="https://boutique.com"
                  />
                </Field>
                <Field label="Consumer key">
                  <input value={form.consumerKey} onChange={(e) => setForm((f) => ({ ...f, consumerKey: e.target.value }))} className={inputClass} autoComplete="off" />
                </Field>
                <Field label="Consumer secret">
                  <input value={form.consumerSecret} onChange={(e) => setForm((f) => ({ ...f, consumerSecret: e.target.value }))} className={inputClass} type="password" autoComplete="new-password" />
                </Field>
                <Button type="button" className="w-full" disabled={busy || !effectiveTenant || meta?.comingSoon} onClick={() => void onConnectWoo()} loading={busy}>
                  <Plug className="size-4" />
                  {t('apps.connect')}
                </Button>
              </div>
            </Panel>
          ) : null}
        </div>

        {/* Connections + receipts */}
        <div className="space-y-4">
          <Panel
            icon={<Store className="size-4" />}
            title={t('apps.connections')}
            lead={t('apps.connectionsLead', { count: rows.length })}
            flush
          >
            {loading ? (
              <SkeletonTable rows={4} columns={columns.length} />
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
                        {row.lastSyncAt ? formatDateTime(row.lastSyncAt, getAppLocale()) : '—'}
                      </span>
                      {row.lastError ? (
                        <span className="mt-0.5 block truncate text-[11px] text-red-600">
                          {shopifyUserFacingError(row.lastError, t('apps.shopify.pcdWebhookFix'))}
                        </span>
                      ) : null}
                      {row.shopifyOfflineToken === 'legacy' ? (
                        <span className="mt-0.5 block text-[11px] font-medium text-amber-800 dark:text-amber-200">
                          {t('apps.shopify.legacyToken')}
                        </span>
                      ) : null}
                      {row.shopifyReconnectRequired ? (
                        <span className="mt-0.5 block text-[11px] font-medium text-red-600">
                          {t('apps.shopify.reconnectRequired')}
                        </span>
                      ) : null}
                    </DataTableCell>
                    <DataTableCell><span className={tone.nums}>{row._count?.orders ?? 0}</span></DataTableCell>
                    <DataTableCell align="end">
                      <div className="flex flex-wrap justify-end gap-1">
                        {provider === 'shopify' && row.status === 'PENDING' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => void copyInstallLink(row.id)}
                          >
                            <Copy className="size-3.5" />
                            {t('apps.copyInstallLink')}
                          </Button>
                        ) : null}
                        {row.status !== 'PENDING' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              setBusy(true)
                              syncAppConnection(token!, row.id, tenantHint)
                                .then(() => reload())
                                .catch((err: Error) => setError(err.message))
                                .finally(() => setBusy(false))
                            }}
                          >
                            <RefreshCw className="size-3.5" />
                            {t('apps.sync')}
                          </Button>
                        ) : null}
                        {isPlatform && provider === 'shopify' && (row.status === 'CONNECTED' || row.status === 'ERROR') ? (
                          <>
                            {row.scopesNeedUpdate ? (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                                Permissions à mettre à jour
                              </span>
                            ) : null}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy || diagnoseBusy}
                              onClick={() => {
                                if (!token) return
                                setSelectedId(row.id)
                                setDiagnoseBusy(true)
                                setDiagnoseChecks(null)
                                diagnoseShopifyWebhooks(token, row.id, tenantHint)
                                  .then((res) => setDiagnoseChecks(res.checks))
                                  .catch((err: Error) => setError(err.message))
                                  .finally(() => setDiagnoseBusy(false))
                              }}
                              loading={diagnoseBusy && selectedId === row.id}
                            >
                              <Stethoscope className="size-3.5" />
                              Diagnostiquer
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => {
                                if (!token) return
                                setBusy(true)
                                reauthorizeShopifyConnection(token, row.id, tenantHint)
                                  .then((res) => {
                                    window.open(res.authorizeUrl, '_blank', 'noopener,noreferrer')
                                  })
                                  .catch((err: Error) => setError(err.message))
                                  .finally(() => setBusy(false))
                              }}
                            >
                              {row.shopifyReconnectRequired
                                ? t('apps.shopify.reconnect')
                                : t('apps.shopify.reauthorize')}
                            </Button>
                            {row.status === 'CONNECTED' ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busy || webhookBusy}
                                onClick={() => {
                                  if (!token) return
                                  setWebhookCheckRow(row)
                                  setWebhookCheck(null)
                                  setWebhookReregister(null)
                                  setWebhookBusy(true)
                                  fetchConnectionWebhooks(token, row.id, tenantHint)
                                    .then(setWebhookCheck)
                                    .catch((err: Error) => setError(err.message))
                                    .finally(() => setWebhookBusy(false))
                                }}
                              >
                                <Webhook className="size-3.5" />
                                {t('apps.verifyWebhooks')}
                              </Button>
                            ) : null}
                          </>
                        ) : null}
                        <Button type="button" variant="destructive" size="sm" onClick={() => setPendingDelete(row)}>
                          {t('apps.disconnect')}
                        </Button>
                      </div>
                    </DataTableCell>
                  </DataTableRow>
                ))}
              </DataTable>
            )}
          </Panel>

          {isPlatform && diagnoseChecks?.length && selectedId ? (
            <Panel icon={<Stethoscope className="size-4" />} title="Diagnostic webhooks">
              <ul className="space-y-2">
                {diagnoseChecks.map((c) => (
                  <li key={c.name} className="rounded-md border border-neutral-100 px-2.5 py-2 text-[12px] dark:border-neutral-800">
                    <div className="flex gap-2">
                      <span className={cn('font-semibold', c.ok ? 'text-emerald-700' : 'text-red-600')}>
                        {c.ok ? 'OK' : 'FAIL'}
                      </span>
                      <div className="min-w-0">
                        <div className="font-medium">{apiTextOr(c.nameText, c.name, locale)}</div>
                        <div className="text-neutral-600 dark:text-neutral-400">
                          {apiTextOr(c.detailText, c.detail, locale)}
                        </div>
                        {!c.ok && c.fix ? (
                          <div className="mt-1 text-amber-800 dark:text-amber-200">
                            → {apiTextOr(c.fixText, c.fix, locale)}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel icon={<Webhook className="size-4" />} title={t('apps.receipts')} flush>
            {!selectedId ? (
              <p className="px-4 py-10 text-center text-[13px] text-neutral-500">{t('apps.selectConnection')}</p>
            ) : (
              <DataTable
                bare
                columns={[
                  { id: 'topic', width: '20%', header: t('apps.col.topic') },
                  { id: 'status', width: '10%', header: t('apps.col.status') },
                  { id: 'time', width: '18%', header: t('apps.col.time') },
                  { id: 'error', width: isPlatform ? '22%' : '52%', header: t('apps.col.error') },
                  ...(isPlatform
                    ? [
                        { id: 'payload', width: '18%', header: 'Payload' },
                        { id: 'retry', width: '12%', align: 'end' as const, header: '' },
                      ]
                    : []),
                ]}
                label={t('apps.receipts')}
                isEmpty={receipts.length === 0}
                empty={t('apps.noReceipts')}
              >
                {receipts.map((row) => (
                  <DataTableRow key={row.id}>
                    <DataTableCell>{row.topic}</DataTableCell>
                    <DataTableCell>
                      <span className={cn(row.status === 'DEAD' && 'font-medium text-red-600')}>{row.status}</span>
                    </DataTableCell>
                    <DataTableCell><span className={cn('text-[12px]', tone.nums)}>{formatDateTime(row.createdAt, getAppLocale())}</span></DataTableCell>
                    <DataTableCell><span className="truncate text-[12px] text-red-600">{row.lastError ?? '—'}</span></DataTableCell>
                    {isPlatform ? (
                      <>
                        <DataTableCell>
                          <span className="block max-w-[140px] truncate font-mono text-[10px] text-neutral-500" title={row.payload != null ? JSON.stringify(row.payload) : undefined}>
                            {row.payload != null ? JSON.stringify(row.payload).slice(0, 60) : '—'}
                          </span>
                        </DataTableCell>
                        <DataTableCell align="end">
                          {(row.status === 'DEAD' || row.status === 'FAILED') ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => {
                                if (!token || !selectedId) return
                                setBusy(true)
                                retryAppReceipt(token, selectedId, row.id, tenantHint)
                                  .then(() => fetchAppReceipts(token, selectedId, tenantHint).then(setReceipts))
                                  .catch((err: Error) => setError(err.message))
                                  .finally(() => setBusy(false))
                              }}
                            >
                              <RotateCcw className="size-3.5" />
                              {t('apps.retry')}
                            </Button>
                          ) : null}
                        </DataTableCell>
                      </>
                    ) : null}
                  </DataTableRow>
                ))}
              </DataTable>
            )}
          </Panel>
        </div>
      </div>

      <ConfirmModal
        open={pendingDelete != null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null)
        }}
        title={t('apps.disconnectTitle')}
        description={pendingDelete ? t('apps.disconnectBody', { name: pendingDelete.name }) : undefined}
        confirmLabel={t('apps.disconnect')}
        cancelLabel={t('common.cancel')}
        tone="danger"
        onConfirm={() => {
          if (!pendingDelete || !token) return
          disconnectAppConnection(token, pendingDelete.id, tenantHint)
            .then(() => {
              setPendingDelete(null)
              return reload()
            })
            .catch((err: Error) => setError(err.message))
        }}
      />

      <Dialog
        open={webhookCheckRow != null}
        onOpenChange={(open) => {
          if (!open) {
            setWebhookCheckRow(null)
            setWebhookCheck(null)
            setWebhookReregister(null)
          }
        }}
      >
        <ModalContent size="lg">
          <ModalHeader
            title={t('apps.verifyWebhooksTitle')}
            description={
              webhookCheckRow ? `${webhookCheckRow.name} · ${webhookCheckRow.externalAccountId}` : t('apps.verifyWebhooksLead')
            }
            onClose={() => {
              setWebhookCheckRow(null)
              setWebhookCheck(null)
              setWebhookReregister(null)
            }}
          />
          <ModalBody>
          {webhookBusy && !webhookCheck ? (
            <SkeletonText lines={3} className="py-6" />
          ) : webhookCheck ? (
            <div className="space-y-3">
              <div>
                <p className="text-[12px] font-medium text-neutral-600 dark:text-neutral-300">{t('apps.expectedCallback')}</p>
                <code className="mt-1 block break-all rounded-md bg-neutral-100 px-2 py-1.5 text-[11px] dark:bg-neutral-800">
                  {webhookCheck.expectedCallbackUrl}
                </code>
                <p
                  className={cn(
                    'mt-1.5 text-[12px]',
                    webhookCheck.subscriptions.length === 0
                      ? 'text-neutral-500'
                      : webhookCheck.matchExpected
                        ? 'text-green-700 dark:text-green-300'
                        : 'font-medium text-red-600 dark:text-red-400',
                  )}
                >
                  {webhookCheck.subscriptions.length === 0
                    ? t('apps.webhooksEmpty')
                    : webhookCheck.matchExpected
                      ? t('apps.webhooksOk')
                      : t('apps.webhooksMismatch')}
                </p>
              </div>
              {webhookCheck.subscriptions.length > 0 ? (
                <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-700">
                  {webhookCheck.subscriptions.map((sub) => {
                    const mismatch =
                      !!sub.callbackUrl && sub.callbackUrl !== webhookCheck.expectedCallbackUrl
                    return (
                      <li key={sub.id || sub.topic} className="px-3 py-2 text-[12px]">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-medium">{sub.topic}</span>
                          <span className={cn(tone.nums, 'text-[11px]')}>
                            {sub.format ?? '—'} · {sub.apiVersion ?? '—'}
                            {mismatch ? (
                              <span className="ml-2 font-medium text-red-600 dark:text-red-400">URL ≠ PUBLIC_API_URL</span>
                            ) : null}
                          </span>
                        </div>
                        <code
                          className={cn(
                            'mt-0.5 block break-all text-[11px]',
                            mismatch
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-neutral-600 dark:text-neutral-300',
                          )}
                        >
                          {sub.callbackUrl ?? '—'}
                        </code>
                      </li>
                    )
                  })}
                </ul>
              ) : null}
              {webhookReregister ? (
                <ul className="space-y-1 rounded-lg border border-neutral-200 p-2 text-[12px] dark:border-neutral-700">
                  {webhookReregister.results.map((r) => (
                    <li key={r.topic} className={r.ok ? 'text-green-700 dark:text-green-300' : 'text-red-600'}>
                      <span className="font-medium">{r.topic}</span>
                      {r.errors.length
                        ? ` — ${r.errors.map((e) => shopifyUserFacingError(e, t('apps.shopify.pcdWebhookFix'))).join('; ')}`
                        : r.ok
                          ? ' ✓'
                          : ''}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          </ModalBody>
          <ModalFooter
            cancelLabel={t('common.cancel')}
            onCancel={() => {
              setWebhookCheckRow(null)
              setWebhookCheck(null)
              setWebhookReregister(null)
            }}
            confirmLabel={t('apps.reregisterWebhooks')}
            confirmDisabled={!webhookCheckRow || !token || webhookBusy}
            confirmLoading={webhookBusy}
            onConfirm={() => {
              if (!webhookCheckRow || !token) return
              setWebhookBusy(true)
              reregisterConnectionWebhooks(token, webhookCheckRow.id, tenantHint)
                .then((res) => {
                  setWebhookReregister(res)
                  setWebhookCheck({
                    expectedCallbackUrl: res.expectedCallbackUrl,
                    subscriptions: res.subscriptions,
                    matchExpected: res.subscriptions.every(
                      (s) => !s.callbackUrl || s.callbackUrl === res.expectedCallbackUrl,
                    ),
                  })
                  return reload()
                })
                .catch((err: Error) => setError(err.message))
                .finally(() => setWebhookBusy(false))
            }}
          />
        </ModalContent>
      </Dialog>
    </section>
  )
}

const inputClass =
  'h-9 w-full rounded-lg border border-neutral-200 bg-white px-2.5 text-[13px] text-neutral-900 outline-none placeholder:text-neutral-400 focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:focus:border-neutral-500'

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
      <div className={cn('border-b border-neutral-100 px-4 py-3 dark:border-neutral-800', flush && 'border-b')}>
        <div className="flex items-center gap-2">
          <span className="inline-flex size-7 items-center justify-center rounded-lg bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
            {icon}
          </span>
          <div className="min-w-0">
            <h3 className="text-[13px] font-semibold leading-4">{title}</h3>
            {lead ? <p className="mt-0.5 text-[12px] text-neutral-500">{lead}</p> : null}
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
      <span className="text-[13px] font-medium leading-4 text-neutral-700 dark:text-neutral-200">{label}</span>
      {children}
    </label>
  )
}

function StatusPill({ status, label }: { status: AppConnectionRow['status']; label: string }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-md px-2 py-0.5 text-[12px] font-medium',
        status === 'CONNECTED' && 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-300',
        status === 'PENDING' && 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
        status === 'ERROR' && 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300',
        status === 'DISCONNECTED' && 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
      )}
    >
      {label}
    </span>
  )
}
