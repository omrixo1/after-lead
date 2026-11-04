import { useEffect, useRef, useState } from 'react'
import { Check, ExternalLink, Loader2, MoreHorizontal, RefreshCw } from 'lucide-react'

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
import { cn } from '@/lib/utils'
import { currentAppDateLocale } from '@/lib/date-format'

const STEPS = ['Demande', 'Préparation', 'Installation', 'Connecté'] as const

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
      onError(err instanceof Error ? err.message : 'Erreur')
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
              label="Domaine Shopify"
              hint="Paramètres → Domaines"
              value={shop}
              onChange={setShop}
              placeholder="ma-boutique.myshopify.com"
            />
            <Button type="button" className="w-full" disabled={busy || !shop.trim()} onClick={() => void submitRequest()}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              Continuer
            </Button>
          </div>
        ) : (
          <Empty>Aucune boutique connectée.</Empty>
        )
      ) : null}

      {view.state === 'REQUESTED' && view.request ? (
        <StatusBlock
          tone="amber"
          title={view.request.externalAccountId}
          meta={`Demande reçue · ${new Date(view.request.createdAt).toLocaleDateString(currentAppDateLocale())}`}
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
                Annuler
              </Button>
            ) : null
          }
        />
      ) : null}

      {view.state === 'IN_PROGRESS' && view.request ? (
        <StatusBlock
          tone="blue"
          title={view.request.externalAccountId}
          meta="Notre équipe configure votre boutique"
        />
      ) : null}

      {view.state === 'READY_TO_INSTALL' ? (
        <div className="max-w-xl space-y-3">
          <StatusBlock tone="blue" title="Prêt à installer" meta="Validez l’app dans Shopify" />
          {manageApps && view.installUrl ? (
            <Button
              type="button"
              className="h-10 w-full"
              onClick={() => window.open(view.installUrl!, '_blank', 'noopener,noreferrer')}
            >
              Installer
              <ExternalLink className="size-3.5" />
            </Button>
          ) : (
            <Empty>Lien d’installation en cours…</Empty>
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
          <StatusBlock tone="red" title={view.request.externalAccountId} meta="Déconnectée" />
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
              Relancer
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
  const [busy, setBusy] = useState(false)

  const pill = displayPill(store.displayStatus)

  return (
    <div className="space-y-3 rounded-xl border border-neutral-200 p-3.5 dark:border-white/10">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-[14px] font-semibold text-neutral-900 dark:text-neutral-100">
              {store.name || store.externalAccountId}
            </p>
            <span
              className={cn(
                'inline-flex shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium',
                pill.className,
              )}
            >
              {pill.label}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[12px] text-neutral-500">{store.externalAccountId}</p>
          <p className="mt-1 text-[12px] text-neutral-600 dark:text-neutral-400">
            Dernière mise à jour {formatLastUpdated(store.lastUpdatedAt)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Commandes aujourd’hui" value={store.ordersToday} />
        <Stat label="Commandes totales" value={store.ordersTotal} />
        <Stat label="Produits synchronisés" value={store.productsSynced} />
      </div>

      <p
        className={cn(
          'text-[12px]',
          store.health === 'ok'
            ? 'text-emerald-700 dark:text-emerald-300'
            : store.health === 'sync_slow'
              ? 'text-amber-800 dark:text-amber-200'
              : 'text-neutral-600 dark:text-neutral-400',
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
              disabled={busy}
              onClick={() => {
                setBusy(true)
                reauthorizeShopifyConnection(token, store.id)
                  .then((res) => {
                    if (res.needsAdminPrep) {
                      onError(res.message || 'Reconnexion à préparer par notre équipe')
                      onChanged()
                      return
                    }
                    const url = res.installUrl || res.authorizeUrl
                    if (!url) {
                      onError('Lien de reconnexion indisponible')
                      return
                    }
                    window.open(url, '_blank', 'noopener,noreferrer')
                    onChanged()
                  })
                  .catch((err: Error) => onError(err.message))
                  .finally(() => setBusy(false))
              }}
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <ExternalLink className="size-3.5" />}
              Reconnecter la boutique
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
              <RefreshCw className={cn('size-3.5', busy && 'animate-spin')} />
              Synchroniser maintenant
            </Button>
          )}

          {store.status !== 'DISCONNECTED' ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="icon" className="size-8 shrink-0" aria-label="Plus d’actions">
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => onDisconnect(store)}
                >
                  Déconnecter
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function displayPill(status: MerchantConnectionCard['displayStatus']) {
  switch (status) {
    case 'connected':
      return {
        label: 'Connectée',
        className: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
      }
    case 'sync_late':
      return {
        label: 'Synchronisation en retard',
        className: 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
      }
    case 'disconnected':
      return {
        label: 'Déconnectée',
        className: 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
      }
    case 'action_required':
    default:
      return {
        label: 'Action requise',
        className: 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300',
      }
  }
}

function formatDurationFr(ms: number): string {
  const min = Math.max(1, Math.round(Math.max(0, ms) / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `${h} h`
  return `${Math.floor(h / 24)} j`
}

function formatLastUpdated(iso: string | null): string {
  if (!iso) return 'jamais'
  const ms = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(ms) || ms < 0) return 'à l’instant'
  if (ms < 60_000) return 'à l’instant'
  return `il y a ${formatDurationFr(ms)}`
}

function Stepper({ active, error = false }: { active: number; error?: boolean }) {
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
                  'inline-flex size-7 items-center justify-center rounded-full text-[11px] font-semibold',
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
                  'max-w-full truncate text-[11px] font-medium',
                  current || done ? 'text-neutral-800 dark:text-neutral-200' : 'text-neutral-400',
                )}
              >
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 ? (
              <div
                className={cn(
                  'mx-1 mb-5 h-px flex-1',
                  i < active || allDone || error
                    ? 'bg-neutral-900 dark:bg-neutral-100'
                    : 'bg-neutral-200 dark:bg-white/10',
                )}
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
        <span className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">{label}</span>
        {hint ? <span className="text-[11px] text-neutral-400">{hint}</span> : null}
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-[13px] outline-none transition-colors placeholder:text-neutral-400 focus:border-neutral-400 dark:border-white/10 dark:bg-white/[0.04] dark:focus:border-white/25"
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
        <p className="truncate text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">{title}</p>
        <p className="mt-0.5 truncate text-[12px] text-neutral-600 dark:text-neutral-400">{meta}</p>
      </div>
      {actions}
    </div>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-center text-[13px] text-neutral-500">{children}</p>
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-neutral-200 px-2.5 py-2 dark:border-white/10">
      <div className="text-[10px] leading-tight text-neutral-500">{label}</div>
      <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
        {value}
      </div>
    </div>
  )
}
