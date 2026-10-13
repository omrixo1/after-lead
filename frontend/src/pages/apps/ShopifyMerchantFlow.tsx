import { useState } from 'react'
import { Check, ExternalLink, Loader2, RefreshCw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  cancelConnectionRequest,
  createConnectionRequest,
  syncAppConnection,
  type AppConnectionRow,
  type ConnectionRequestView,
} from '@/lib/apps-api'
import { cn } from '@/lib/utils'

const STEPS = ['Demande', 'Préparation', 'Installation', 'Connecté'] as const

function stepIndex(state: ConnectionRequestView['state']) {
  if (state === 'CONNECTED') return 3
  if (state === 'READY_TO_INSTALL') return 2
  if (state === 'IN_PROGRESS' || state === 'REQUESTED') return 1
  return 0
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
  onDisconnect: (row: AppConnectionRow) => void
}) {
  const [shop, setShop] = useState('')
  const [busy, setBusy] = useState(false)
  const active = stepIndex(view.state)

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
      <Stepper active={active} />

      {view.state === 'NOT_REQUESTED' ? (
        manageApps ? (
          <div className="space-y-3">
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
          meta={`Demande reçue · ${new Date(view.request.createdAt).toLocaleDateString()}`}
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

      {view.connections && view.connections.length > 1 ? (
        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 dark:divide-white/[0.06] dark:border-white/10">
          {view.connections.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
              <span className="truncate font-medium text-neutral-800 dark:text-neutral-200">
                {c.externalAccountId}
              </span>
              <span className="shrink-0 text-neutral-500">{c.status}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {view.state === 'READY_TO_INSTALL' ? (
        <div className="space-y-3">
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

      {view.state === 'CONNECTED' && view.connection ? (
        <ConnectedCard
          token={token}
          manageApps={manageApps}
          connection={view.connection}
          stats={view.stats}
          onChanged={onChanged}
          onError={onError}
          onDisconnect={onDisconnect}
        />
      ) : null}

      {(view.state === 'ERROR' || view.state === 'DISCONNECTED') && view.connection ? (
        <div className="space-y-3">
          <StatusBlock
            tone="red"
            title={view.connection.externalAccountId}
            meta={
              view.state === 'ERROR'
                ? view.connection.lastError || 'Erreur de connexion'
                : 'Déconnectée'
            }
          />
          {manageApps ? (
            <div className="flex gap-2">
              {view.installUrl || view.connection.status === 'PENDING' ? (
                <Button
                  type="button"
                  className="flex-1"
                  onClick={() => view.installUrl && window.open(view.installUrl, '_blank', 'noopener,noreferrer')}
                >
                  Reconnecter
                </Button>
              ) : (
                <Button
                  type="button"
                  className="flex-1"
                  onClick={() => {
                    setBusy(true)
                    createConnectionRequest(token, 'shopify', {
                      externalAccountId: view.connection!.externalAccountId,
                    })
                      .then(() => onChanged())
                      .catch((err: Error) => onError(err.message))
                      .finally(() => setBusy(false))
                  }}
                >
                  Relancer
                </Button>
              )}
              <Button type="button" variant="outline" onClick={() => window.open('mailto:support@afterlead.io')}>
                Support
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function Stepper({ active }: { active: number }) {
  return (
    <ol className="flex items-center gap-0">
      {STEPS.map((label, i) => {
        const done = i < active
        const current = i === active
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center">
            <div className="flex min-w-0 flex-col items-center gap-1.5">
              <span
                className={cn(
                  'inline-flex size-7 items-center justify-center rounded-full text-[11px] font-semibold',
                  done && 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900',
                  current && 'bg-neutral-900 text-white ring-4 ring-neutral-900/10 dark:bg-neutral-100 dark:text-neutral-900 dark:ring-white/10',
                  !done && !current && 'bg-neutral-100 text-neutral-400 dark:bg-white/10 dark:text-neutral-500',
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={2.5} /> : i + 1}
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
                  i < active ? 'bg-neutral-900 dark:bg-neutral-100' : 'bg-neutral-200 dark:bg-white/10',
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

function ConnectedCard({
  token,
  manageApps,
  connection,
  stats,
  onChanged,
  onError,
  onDisconnect,
}: {
  token: string
  manageApps: boolean
  connection: AppConnectionRow
  stats: ConnectionRequestView['stats']
  onChanged: () => void
  onError: (m: string) => void
  onDisconnect: (row: AppConnectionRow) => void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-3">
      <StatusBlock
        tone="green"
        title={connection.externalAccountId}
        meta={
          connection.lastSyncAt
            ? `Sync ${new Date(connection.lastSyncAt).toLocaleString()}`
            : 'Connectée'
        }
      />
      {stats ? (
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Aujourd’hui" value={stats.ordersToday} />
          <Stat label="Total" value={stats.ordersTotal} />
        </div>
      ) : null}
      {stats?.recentEvents?.length ? (
        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 dark:divide-white/[0.06] dark:border-white/10">
          {stats.recentEvents.slice(0, 5).map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
              <span className="truncate text-neutral-700 dark:text-neutral-300">{e.topic}</span>
              <span className="shrink-0 tabular-nums text-neutral-400">
                {new Date(e.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {manageApps ? (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              syncAppConnection(token, connection.id)
                .then(() => onChanged())
                .catch((err: Error) => onError(err.message))
                .finally(() => setBusy(false))
            }}
          >
            <RefreshCw className={cn('size-3.5', busy && 'animate-spin')} />
            Sync
          </Button>
          <Button type="button" variant="destructive" onClick={() => onDisconnect(connection)}>
            Déconnecter
          </Button>
        </div>
      ) : null}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-neutral-200 px-3 py-2.5 dark:border-white/10">
      <div className="text-[11px] text-neutral-500">{label}</div>
      <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">{value}</div>
    </div>
  )
}
