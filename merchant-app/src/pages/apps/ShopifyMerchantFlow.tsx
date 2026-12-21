import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, CirclePlus, ExternalLink, MoreHorizontal } from 'lucide-react'
import { RefreshIcon, WizardProgress } from '@afterlead/ui'
import {
  findShopifyLookalike,
  isShopifyProtectedCustomerDataError,
  parseShopifyShopDomain,
} from '@afterlead/shared'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  cancelConnectionRequest,
  createConnectionRequest,
  reauthorizeShopifyConnection,
  reregisterShopifyWebhooks,
  syncAppConnection,
  type ConnectionRequestView,
  type MerchantConnectionCard,
} from '@/lib/apps-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { formatRelativeAgoIso } from '@/lib/relative-ago'
import { cn } from '@/lib/utils'
import { currentAppDateLocale } from '@/lib/date-format'

const STEPS: MessageKey[] = [
  'apps.flow.shopify.step.request',
  'apps.flow.shopify.step.prep',
  'apps.flow.shopify.step.install',
  'apps.flow.shopify.step.connected',
]

function stepIndex(state: ConnectionRequestView['state']) {
  if (state === 'CONNECTED' || state === 'ERROR') return 3
  if (state === 'READY_TO_INSTALL') return 2
  if (state === 'IN_PROGRESS' || state === 'REQUESTED') return 1
  return 0
}

function isConnectedLike(state: ConnectionRequestView['state']) {
  return state === 'CONNECTED' || state === 'ERROR' || state === 'DISCONNECTED'
}

export function ShopifyMerchantFlow({
  token,
  manageApps,
  view,
  onChanged,
  onError,
  onDisconnect,
  onDelete,
}: {
  token: string
  manageApps: boolean
  view: ConnectionRequestView
  onChanged: () => void
  onError: (message: string) => void
  onDisconnect: (row: MerchantConnectionCard) => void
  onDelete: (row: MerchantConnectionCard) => void
}) {
  const { t } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const [shop, setShop] = useState('')
  const [busy, setBusy] = useState(false)
  const [addingAnother, setAddingAnother] = useState(false)
  const [lookalike, setLookalike] = useState<{ entered: string; existing: string } | null>(null)
  const addFromQuery = searchParams.get('add') === '1'
  const webhooksWarn = searchParams.get('webhooks') === 'warn'
  const showAddAnotherForm = addingAnother || addFromQuery
  const active = stepIndex(view.state)
  const stepError = view.state === 'ERROR'
  const showStepper = !isConnectedLike(view.state)
  const stores = view.stores ?? []
  const showStoreList = stores.length > 1
  const pendingRequestStatus = view.request?.status ?? null
  const hasActiveRequest =
    pendingRequestStatus === 'REQUESTED' ||
    pendingRequestStatus === 'IN_PROGRESS' ||
    pendingRequestStatus === 'READY_TO_INSTALL'
  const onChangedRef = useRef(onChanged)
  useEffect(() => {
    onChangedRef.current = onChanged
  }, [onChanged])

  // Poll only while OAuth / connection request is in flight — stop once connected.
  const oauthInProgress =
    hasActiveRequest ||
    view.state === 'REQUESTED' ||
    view.state === 'IN_PROGRESS' ||
    view.state === 'READY_TO_INSTALL'
  useEffect(() => {
    if (!oauthInProgress) return
    const id = window.setInterval(() => onChangedRef.current(), 15_000)
    return () => window.clearInterval(id)
  }, [oauthInProgress])

  function knownShops() {
    return [
      ...stores.map((s) => s.externalAccountId),
      ...(view.request?.externalAccountId ? [view.request.externalAccountId] : []),
    ]
  }

  async function submitRequest(acknowledgeLookalike = false) {
    const parsed = parseShopifyShopDomain(shop)
    if (!parsed.ok) {
      onError(t('apps.flow.shopify.domainInvalid'))
      return
    }
    if (!acknowledgeLookalike) {
      const existing = findShopifyLookalike(parsed.shop, knownShops())
      if (existing) {
        setLookalike({ entered: parsed.shop, existing })
        return
      }
    }
    setBusy(true)
    try {
      await createConnectionRequest(token, 'shopify', {
        externalAccountId: parsed.shop,
        acknowledgeLookalike,
      })
      setShop('')
      setLookalike(null)
      setAddingAnother(false)
      onChanged()
    } catch (err) {
      onError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      {webhooksWarn ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-body-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {t('apps.flow.shopify.webhooksWarn')}
        </p>
      ) : null}
      {showStepper ? <Stepper active={active} error={stepError} /> : null}

      {view.state === 'NOT_REQUESTED' ? (
        manageApps ? (
          <div className="max-w-xl space-y-3">
            <Field
              label={t('apps.flow.shopify.domain')}
              hint={t('apps.flow.shopify.domainHint')}
              value={shop}
              onChange={setShop}
              placeholder={t('apps.flow.shopify.domainPlaceholder')}
            />
            <Button type="button" className="w-full" disabled={busy || !shop.trim()} onClick={() => void submitRequest()} loading={busy}>
              {t('apps.flow.continue')}
            </Button>
            {lookalike ? (
              <LookalikeWarning
                entered={lookalike.entered}
                existing={lookalike.existing}
                busy={busy}
                onConfirm={() => void submitRequest(true)}
              />
            ) : null}
          </div>
        ) : (
          <Empty>{t('apps.flow.shopify.noStore')}</Empty>
        )
      ) : null}

      {(view.state === 'REQUESTED' || pendingRequestStatus === 'REQUESTED') && view.request ? (
        <StatusBlock
          tone="amber"
          title={view.request.externalAccountId}
          meta={t('apps.flow.shopify.requestReceived', {
            date: new Date(view.request.createdAt).toLocaleDateString(currentAppDateLocale()),
          })}
          actions={
            manageApps ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setBusy(true)
                  cancelConnectionRequest(token, 'shopify')
                    .then(() => onChanged())
                    .catch((err: Error) => onError(err.message))
                    .finally(() => setBusy(false))
                }}
              >
                {t('common.cancel')}
              </Button>
            ) : null
          }
        />
      ) : null}

      {(view.state === 'IN_PROGRESS' || pendingRequestStatus === 'IN_PROGRESS') && view.request ? (
        <StatusBlock
          tone="blue"
          title={view.request.externalAccountId}
          meta={t('apps.flow.shopify.teamConfiguring')}
        />
      ) : null}

      {view.state === 'READY_TO_INSTALL' || pendingRequestStatus === 'READY_TO_INSTALL' ? (
        <div className="max-w-xl space-y-3">
          <StatusBlock
            tone="blue"
            title={t('apps.flow.shopify.readyTitle')}
            meta={view.request?.externalAccountId ?? t('apps.flow.shopify.readyMeta')}
          />
          {manageApps && view.installUrl ? (
            <Button
              type="button"
              className="h-10 w-full"
              onClick={() => window.open(view.installUrl!, '_blank', 'noopener,noreferrer')}
            >
              {t('apps.flow.shopify.install')}
              <ExternalLink className="size-3.5" />
            </Button>
          ) : (
            <Empty>{t('apps.flow.shopify.installPending')}</Empty>
          )}
        </div>
      ) : null}

      {manageApps && isConnectedLike(view.state) && !hasActiveRequest ? (
        showAddAnotherForm ? (
          <div className="max-w-xl space-y-3 rounded-xl border border-neutral-200 p-3.5 dark:border-white/10">
            <Field
              label={t('apps.flow.shopify.domain')}
              hint={t('apps.flow.shopify.domainHint')}
              value={shop}
              onChange={setShop}
              placeholder={t('apps.flow.shopify.domainPlaceholder')}
            />
            <div className="flex items-center gap-2">
              <Button
                type="button"
                disabled={busy || !shop.trim()}
                onClick={() => void submitRequest()}
                loading={busy}
              >
                {t('apps.flow.continue')}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setShop('')
                  setLookalike(null)
                  setAddingAnother(false)
                  if (addFromQuery) {
                    const next = new URLSearchParams(searchParams)
                    next.delete('add')
                    setSearchParams(next, { replace: true })
                  }
                }}
              >
                {t('common.cancel')}
              </Button>
            </div>
            {lookalike ? (
              <LookalikeWarning
                entered={lookalike.entered}
                existing={lookalike.existing}
                busy={busy}
                onConfirm={() => void submitRequest(true)}
              />
            ) : null}
          </div>
        ) : (
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAddingAnother(true)}
            >
              <CirclePlus className="size-4" />
              {t('apps.flow.shopify.addAnother')}
            </Button>
          </div>
        )
      ) : null}

      {showStoreList ? (
        <ul className="grid items-start gap-3 xl:grid-cols-2">
          {stores.map((store) => (
            <li key={store.id}>
              <StoreCard
                token={token}
                manageApps={manageApps}
                store={store}
                onChanged={onChanged}
                onError={onError}
                onDisconnect={onDisconnect}
                onDelete={onDelete}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {!showStoreList && view.store && isConnectedLike(view.state) ? (
        <StoreCard
          token={token}
          manageApps={manageApps}
          store={view.store}
          onChanged={onChanged}
          onError={onError}
          onDisconnect={onDisconnect}
          onDelete={onDelete}
        />
      ) : null}

      {!showStoreList && view.state === 'DISCONNECTED' && !view.store && view.request ? (
        <div className="space-y-3">
          <StatusBlock tone="red" title={view.request.externalAccountId} meta={t('apps.flow.shopify.status.disconnected')} />
          {manageApps ? (
            <Button
              type="button"
              className="w-full"
              onClick={() => {
                setBusy(true)
                createConnectionRequest(token, 'shopify', {
                  externalAccountId: view.request!.externalAccountId,
                })
                  .then(() => onChanged())
                  .catch((err: Error) => onError(err.message))
                  .finally(() => setBusy(false))
              }}
            >
              {t('apps.flow.shopify.requestAgain')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export function StoreCard({
  token,
  manageApps,
  store,
  onChanged,
  onError,
  onDisconnect,
  onDelete,
}: {
  token: string
  manageApps: boolean
  store: MerchantConnectionCard
  onChanged: () => void
  onError: (m: string) => void
  onDisconnect: (row: MerchantConnectionCard) => void
  onDelete: (row: MerchantConnectionCard) => void
}) {
  const { t, locale } = useI18n()
  const [busy, setBusy] = useState(false)

  const pill = displayPill(store.displayStatus)

  return (
    <div className="space-y-3 rounded-xl border border-neutral-200 p-3.5 dark:border-white/10">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-body-md text-neutral-900 dark:text-neutral-100">
              {store.name || store.externalAccountId}
            </p>
            <span
              className={cn(
                'inline-flex shrink-0 rounded-md px-2 py-0.5 text-badge',
                pill.className,
              )}
            >
              {t(pill.label)}
            </span>
          </div>
          <p className="mt-0.5 truncate text-body-sm text-neutral-500">{store.externalAccountId}</p>
          <p className="mt-1 text-body-sm text-neutral-600 dark:text-neutral-400">
            {t('apps.flow.shopify.lastUpdated', {
              when: store.lastUpdatedAt
                ? formatRelativeAgoIso(store.lastUpdatedAt, locale)
                : t('apps.flow.shopify.never'),
            })}
          </p>
          <p className="mt-0.5 text-body-sm text-neutral-600 dark:text-neutral-400">
            {t('apps.flow.shopify.missedByWebhook', { count: store.missedByWebhook ?? 0 })}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label={t('apps.flow.shopify.ordersToday')} value={store.ordersToday} />
        <Stat label={t('apps.flow.shopify.ordersTotal')} value={store.ordersTotal} />
        <Stat label={t('apps.flow.shopify.productsSynced')} value={store.productsSynced} />
      </div>

      <p
        className={cn(
          'text-body-sm',
          store.health === 'ok'
            ? 'text-emerald-700 dark:text-emerald-300'
            : store.health === 'sync_slow'
              ? 'text-amber-800 dark:text-amber-200'
              : 'text-neutral-600 dark:text-neutral-400',
        )}
      >
        {store.needsReconnect
          ? t('apps.flow.shopify.reconnectRequired')
          : isShopifyProtectedCustomerDataError(store.webhookWarning) ||
              isShopifyProtectedCustomerDataError(store.healthMessage)
            ? t('apps.flow.shopify.pcdWebhookFix')
            : store.healthMessage}
      </p>

      {manageApps ? (
        <div className="flex flex-wrap items-center gap-2">
          {store.webhookWarning ? (
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              loading={busy}
              onClick={() => {
                setBusy(true)
                reregisterShopifyWebhooks(token, store.id)
                  .then(() => onChanged())
                  .catch((err: Error) => onError(err.message))
                  .finally(() => setBusy(false))
              }}
            >
              {t('apps.flow.shopify.retryWebhooks')}
            </Button>
          ) : null}
          {store.needsReconnect || store.status === 'DISCONNECTED' ? (
            <Button
              type="button"
              className="flex-1"
              loading={busy}
              onClick={() => {
                setBusy(true)
                reauthorizeShopifyConnection(token, store.id)
                  .then((res) => {
                    if (res.needsAdminPrep) {
                      onError(res.message || t('apps.flow.shopify.reconnectPrep'))
                      onChanged()
                      return
                    }
                    const url = res.installUrl || res.authorizeUrl
                    if (!url) {
                      onError(t('apps.flow.shopify.reconnectUnavailable'))
                      return
                    }
                    window.open(url, '_blank', 'noopener,noreferrer')
                    onChanged()
                  })
                  .catch((err: Error) => onError(err.message))
                  .finally(() => setBusy(false))
              }}
            >
              <ExternalLink className="size-3.5" />
              {t('apps.flow.shopify.reconnect')}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              disabled={busy}
              onClick={() => {
                setBusy(true)
                syncAppConnection(token, store.id)
                  .then(() => onChanged())
                  .catch((err: Error) => onError(err.message))
                  .finally(() => setBusy(false))
              }}
            >
              <RefreshIcon spinning={busy} />
              {t('apps.flow.shopify.syncNow')}
            </Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="icon" className="size-8 shrink-0" aria-label={t('apps.flow.shopify.moreActions')}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {store.status !== 'DISCONNECTED' ? (
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => onDisconnect(store)}
                >
                  {t('apps.flow.shopify.disconnect')}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDelete(store)}
              >
                {t('apps.flow.shopify.delete')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}
    </div>
  )
}

function displayPill(status: MerchantConnectionCard['displayStatus']): { label: MessageKey; className: string } {
  switch (status) {
    case 'connected':
      return {
        label: 'apps.flow.shopify.status.connected',
        className: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
      }
    case 'sync_late':
      return {
        label: 'apps.flow.shopify.status.syncLate',
        className: 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
      }
    case 'disconnected':
      return {
        label: 'apps.flow.shopify.status.disconnected',
        className: 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
      }
    case 'action_required':
    default:
      return {
        label: 'apps.flow.shopify.status.actionRequired',
        className: 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300',
      }
  }
}

function Stepper({ active, error = false }: { active: number; error?: boolean }) {
  const { t } = useI18n()
  const allDone = active >= STEPS.length - 1 && !error
  return (
    <ol className="flex items-center gap-0">
      {STEPS.map((label, i) => {
        const isFinal = i === STEPS.length - 1
        const done = i < active || (allDone && i === active)
        const current = (!allDone && i === active) || (error && isFinal)
        const isFinalDone = allDone && isFinal
        const isFinalError = error && isFinal
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center">
            <div className="flex min-w-0 flex-col items-center gap-1.5">
              <span
                className={cn(
                  'inline-flex size-7 items-center justify-center rounded-full text-body-xs transition-[background-color,color,box-shadow] duration-300',
                  isFinalError && 'bg-red-600 text-white ring-4 ring-red-600/15 dark:bg-red-500',
                  isFinalDone && 'bg-emerald-600 text-white dark:bg-emerald-500',
                  done && !isFinalDone && !isFinalError && 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900',
                  current && !isFinalError && 'bg-neutral-900 text-white ring-4 ring-neutral-900/10 dark:bg-neutral-100 dark:text-neutral-900 dark:ring-white/10',
                  !done && !current && !isFinalError && 'bg-neutral-100 text-neutral-400 dark:bg-white/10 dark:text-neutral-500',
                )}
              >
                {isFinalError ? '!' : done ? <Check className="size-3.5" strokeWidth={2.5} /> : i + 1}
              </span>
              <span
                className={cn(
                  'max-w-full truncate text-body-xs',
                  current || done ? 'text-neutral-800 dark:text-neutral-200' : 'text-neutral-400',
                )}
              >
                {t(label)}
              </span>
            </div>
            {i < STEPS.length - 1 ? (
              <WizardProgress
                value={i < active || allDone || error ? 1 : 0}
                total={1}
                className="mx-1 mb-5 h-px flex-1"
                fillClassName="bg-neutral-900 dark:bg-neutral-100"
              />
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}

function Field({
  label,
  hint,
  value,
  onChange,
  placeholder,
}: {
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
  placeholder: string
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-label text-neutral-800 dark:text-neutral-100">{label}</span>
        {hint ? <span className="text-body-xs text-neutral-400">{hint}</span> : null}
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-body-md outline-none transition-colors placeholder:text-neutral-400 focus:border-neutral-400 dark:border-white/10 dark:bg-white/[0.04] dark:focus:border-white/25"
      />
    </label>
  )
}

function StatusBlock({
  tone,
  title,
  meta,
  actions,
}: {
  tone: 'amber' | 'blue' | 'red' | 'green'
  title: string
  meta: string
  actions?: React.ReactNode
}) {
  const tones = {
    amber: 'border-amber-200/80 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/30',
    blue: 'border-blue-200/80 bg-blue-50/70 dark:border-blue-900/50 dark:bg-blue-950/30',
    red: 'border-red-200/80 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/30',
    green: 'border-emerald-200/80 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30',
  }
  return (
    <div className={cn('flex items-start justify-between gap-3 rounded-xl border px-3.5 py-3', tones[tone])}>
      <div className="min-w-0">
        <p className="truncate text-heading-md text-neutral-900 dark:text-neutral-100">{title}</p>
        <p className="mt-0.5 truncate text-body-sm text-neutral-600 dark:text-neutral-400">{meta}</p>
      </div>
      {actions}
    </div>
  )
}

function LookalikeWarning({
  entered,
  existing,
  busy,
  onConfirm,
}: {
  entered: string
  existing: string
  busy: boolean
  onConfirm: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 dark:border-amber-900/50 dark:bg-amber-950/30">
      <p className="text-body-sm text-amber-950 dark:text-amber-100">
        {t('apps.flow.shopify.lookalike', { entered, existing })}
      </p>
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onConfirm}>
        {t('apps.flow.shopify.lookalikeConfirm')}
      </Button>
    </div>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-center text-label text-neutral-500">{children}</p>
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-neutral-200 px-2.5 py-2 dark:border-white/10">
      <div className="text-body-xs text-neutral-500">{label}</div>
      <div className="mt-0.5 text-heading-lg tabular-nums text-neutral-900 dark:text-neutral-100">
        {value}
      </div>
    </div>
  )
}
