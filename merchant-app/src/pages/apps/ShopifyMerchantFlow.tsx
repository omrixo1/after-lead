import { useEffect, useRef, useState } from 'react'
import { Check, ExternalLink, MoreHorizontal } from 'lucide-react'
import { RefreshIcon, WizardProgress } from '@afterlead/ui'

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
}: {
 token: string
 manageApps: boolean
 view: ConnectionRequestView
 onChanged: () => void
 onError: (message: string) => void
 onDisconnect: (row: MerchantConnectionCard) => void
}) {
 const { t } = useI18n()
 const [shop, setShop] = useState('')
 const [busy, setBusy] = useState(false)
 const active = stepIndex(view.state)
 const stepError = view.state === 'ERROR'
 const showStepper = !isConnectedLike(view.state)
 const stores = view.stores ?? []
 const showStoreList = stores.length > 1
 const onChangedRef = useRef(onChanged)
 onChangedRef.current = onChanged

 // Poll only while OAuth / connection request is in flight — stop once connected.
 const oauthInProgress =
 view.state === 'REQUESTED' || view.state === 'IN_PROGRESS' || view.state === 'READY_TO_INSTALL'
 useEffect(() => {
 if (!oauthInProgress) return
 const id = window.setInterval(() => onChangedRef.current(), 15_000)
 return () => window.clearInterval(id)
 }, [oauthInProgress])

 async function submitRequest() {
 setBusy(true)
 try {
 await createConnectionRequest(token, 'shopify', { externalAccountId: shop })
 onChanged()
 } catch (err) {
 onError(err instanceof Error ? err.message : t('common.error'))
 } finally {
 setBusy(false)
 }
 }

 return (
 <div className="space-y-5">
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
 </div>
 ) : (
 <Empty>{t('apps.flow.shopify.noStore')}</Empty>
 )
 ) : null}

 {view.state === 'REQUESTED' && view.request ? (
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

 {view.state === 'IN_PROGRESS' && view.request ? (
 <StatusBlock
 tone="blue"
 title={view.request.externalAccountId}
 meta={t('apps.flow.shopify.teamConfiguring')}
 />
 ) : null}

 {view.state === 'READY_TO_INSTALL' ? (
 <div className="max-w-xl space-y-3">
 <StatusBlock tone="blue" title={t('apps.flow.shopify.readyTitle')} meta={t('apps.flow.shopify.readyMeta')} />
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
}: {
 token: string
 manageApps: boolean
 store: MerchantConnectionCard
 onChanged: () => void
 onError: (m: string) => void
 onDisconnect: (row: MerchantConnectionCard) => void
}) {
 const { t, locale } = useI18n()
 const [busy, setBusy] = useState(false)

 const pill = displayPill(store.displayStatus)

 return (
 <div className="space-y-3 rounded-xl border border-default p-3.5 border-default">
 <div className="flex items-start justify-between gap-3">
 <div className="min-w-0">
 <div className="flex flex-wrap items-center gap-2">
 <p className="truncate text-body-md text-ink text-ink-disabled">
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
 <p className="mt-0.5 truncate text-body-sm text-ink-secondary">{store.externalAccountId}</p>
 <p className="mt-1 text-body-sm text-ink text-ink-disabled">
 {t('apps.flow.shopify.lastUpdated', {
 when: store.lastUpdatedAt
 ? formatRelativeAgoIso(store.lastUpdatedAt, locale)
 : t('apps.flow.shopify.never'),
 })}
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
 ? 'text-tone-success-fg text-tone-success'
 : store.health === 'sync_slow'
 ? 'text-tone-warning-fg text-tone-warning'
 : 'text-ink text-ink-disabled',
 )}
 >
 {store.healthMessage}
 </p>

 {manageApps ? (
 <div className="flex flex-wrap items-center gap-2">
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

 {store.status !== 'DISCONNECTED' ? (
 <DropdownMenu>
 <DropdownMenuTrigger asChild>
 <Button type="button" variant="outline" size="icon" className="size-8 shrink-0" aria-label={t('apps.flow.shopify.moreActions')}>
 <MoreHorizontal className="size-4" />
 </Button>
 </DropdownMenuTrigger>
 <DropdownMenuContent align="end">
 <DropdownMenuItem
 variant="destructive"
 onClick={() => onDisconnect(store)}
 >
 {t('apps.flow.shopify.disconnect')}
 </DropdownMenuItem>
 </DropdownMenuContent>
 </DropdownMenu>
 ) : null}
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
 className: 'bg-tone-success text-tone-success-fg bg-tone-success-fg/40 text-tone-success',
 }
 case 'sync_late':
 return {
 label: 'apps.flow.shopify.status.syncLate',
 className: 'bg-tone-warning text-tone-warning-fg bg-tone-warning-fg/40 text-tone-warning',
 }
 case 'disconnected':
 return {
 label: 'apps.flow.shopify.status.disconnected',
 className: 'bg-fill text-ink bg-surface/10 text-ink-disabled',
 }
 case 'action_required':
 default:
 return {
 label: 'apps.flow.shopify.status.actionRequired',
 className: 'bg-tone-critical text-tone-critical-fg bg-tone-critical-fg/40 text-tone-critical',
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
 isFinalError && 'bg-tone-critical-fg text-ink ring-4 ring-tone-critical/15 bg-tone-critical',
 isFinalDone && 'bg-tone-success-fg text-ink bg-tone-success',
 done && !isFinalDone && !isFinalError && 'bg-surface-0 text-ink bg-fill text-ink',
 current && !isFinalError && 'bg-surface-0 text-ink ring-4 ring-default/10 bg-fill text-ink dark:ring-white/10',
 !done && !current && !isFinalError && 'bg-fill text-ink-disabled bg-surface/10 text-ink-secondary',
 )}
 >
 {isFinalError ? '!' : done ? <Check className="size-3.5" strokeWidth={2.5} /> : i + 1}
 </span>
 <span
 className={cn(
 'max-w-full truncate text-body-xs',
 current || done ? 'text-ink text-ink-disabled' : 'text-ink-disabled',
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
 fillClassName="bg-surface-0 bg-fill"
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
 <span className="text-label text-ink text-ink-disabled">{label}</span>
 {hint ? <span className="text-body-xs text-ink-disabled">{hint}</span> : null}
 </span>
 <input
 value={value}
 onChange={(e) => onChange(e.target.value)}
 placeholder={placeholder}
 className="h-10 w-full rounded-[20px] bg-surface shadow-card border-0 px-3 text-body-md outline-none transition-colors placeholder:text-ink-disabled focus:border-default border-default bg-surface/[0.04] focus:border-default"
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
 amber: 'border-tone-warning/80 bg-tone-warning/70 border-tone-warning/50 bg-tone-warning-fg/30',
 blue: 'border-tone-info/80 bg-tone-info/70 border-tone-info/50 bg-tone-info-fg/30',
 red: 'border-tone-critical/80 bg-tone-critical/70 border-tone-critical/50 bg-tone-critical-fg/30',
 green: 'border-tone-success/80 bg-tone-success/70 border-tone-success/50 bg-tone-success-fg/30',
 }
 return (
 <div className={cn('flex items-start justify-between gap-3 rounded-xl border px-3.5 py-3', tones[tone])}>
 <div className="min-w-0">
 <p className="truncate text-heading-md text-ink text-ink-disabled">{title}</p>
 <p className="mt-0.5 truncate text-body-sm text-ink text-ink-disabled">{meta}</p>
 </div>
 {actions}
 </div>
 )
}

function Empty({ children }: { children: React.ReactNode }) {
 return <p className="text-center text-label text-ink-secondary">{children}</p>
}

function Stat({ label, value }: { label: string; value: number }) {
 return (
 <div className="rounded-xl border border-default px-2.5 py-2 border-default">
 <div className="text-body-xs text-ink-secondary">{label}</div>
 <div className="mt-0.5 text-heading-lg tabular-nums text-ink text-ink-disabled">
 {value}
 </div>
 </div>
 )
}
