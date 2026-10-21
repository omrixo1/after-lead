import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2, RefreshCw } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  disconnectAppConnection,
  fetchAppConnections,
  fetchProviderRequest,
  syncAppConnection,
  type AppConnectionRow,
  type MerchantConnectionCard,
} from '@/lib/apps-api'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import {
  CONNECTION_STATE_LABEL,
  INTEGRATION_LABEL,
  fetchChannels,
  type SalesChannelView,
} from '@/lib/sales-channels-api'
import { fetchShipperAccount } from '@/lib/shipper-api'
import { cn } from '@/lib/utils'
import { CarrierStageMappingSection } from '@/pages/apps/CarrierStageMappingSection'
import { StoreCard } from '@/pages/apps/ShopifyMerchantFlow'
import { WooCommerceMerchantFlow } from '@/pages/apps/WooCommerceMerchantFlow'
import { SettingsPageSkeleton, sx } from '@/pages/settings/settings-ui'

const STATUS_PILL: Record<string, string> = {
  CONNECTED: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
  PENDING: 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  ERROR: 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300',
  DISCONNECTED: 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
}

const STATUS_LABEL: Record<string, string> = {
  CONNECTED: 'Connectée',
  PENDING: 'En attente',
  ERROR: 'Erreur',
  DISCONNECTED: 'Déconnectée',
}

/**
 * Vue connexion d’UN canal de vente : uniquement sa connexion
 * (statut, synchronisation, reconnexion, déconnexion) + la
 * correspondance des étapes transporteur du compte d’expédition.
 */
export function SettingsChannelConnectionPage() {
  const { channelId = '' } = useParams()
  const navigate = useNavigate()
  const { token, user } = useAuth()
  const canManage = canManageApps(user)

  const [channel, setChannel] = useState<SalesChannelView | null>(null)
  const [shopifyCard, setShopifyCard] = useState<MerchantConnectionCard | null>(null)
  const [wooRow, setWooRow] = useState<AppConnectionRow | null>(null)
  const [shipperAccountId, setShipperAccountId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pendingDisconnect, setPendingDisconnect] = useState<
    MerchantConnectionCard | AppConnectionRow | null
  >(null)

  async function load() {
    if (!token) return
    try {
      const res = await fetchChannels(token)
      const found = res.items.find((c) => c.id === channelId) ?? null
      setChannel(found)
      if (!found?.connection) {
        setShopifyCard(null)
        setWooRow(null)
        return
      }
      if (found.integration === 'shopify') {
        const view = await fetchProviderRequest(token, 'shopify')
        const card =
          (view.stores ?? []).find((s) => s.id === found.connection!.id) ??
          (view.store?.id === found.connection.id ? view.store : null)
        setShopifyCard(card)
      } else {
        const rows = await fetchAppConnections(token, found.integration)
        setWooRow(rows.find((r) => r.id === found.connection!.id) ?? null)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement impossible')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, channelId])

  useEffect(() => {
    if (!token) return
    fetchShipperAccount(token)
      .then((account) => {
        setShipperAccountId(account?.connected && account?.accountId ? account.accountId : null)
      })
      .catch(() => setShipperAccountId(null))
  }, [token])

  async function disconnect() {
    if (!token || !pendingDisconnect) return
    setBusy(true)
    try {
      await disconnectAppConnection(token, pendingDisconnect.id)
      setPendingDisconnect(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Déconnexion impossible')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <SettingsPageSkeleton variant="form" />
  if (!canManage) {
    return (
      <div className={sx.card}>
        <p className="text-[13.5px] text-neutral-600 dark:text-neutral-300">
          Seuls le propriétaire et les administrateurs peuvent gérer les connexions des canaux.
        </p>
      </div>
    )
  }
  if (!channel) {
    return (
      <div className={sx.card}>
        <p className="text-[13.5px] text-neutral-600 dark:text-neutral-300">Canal introuvable.</p>
        <Link to="/app/settings/canaux/canaux-vente" className="mt-2 inline-block text-[13px] font-medium">
          ← Retour aux canaux de vente
        </Link>
      </div>
    )
  }

  const connection = channel.connection

  return (
    <div>
      <button
        type="button"
        onClick={() => navigate('/app/settings/canaux/canaux-vente')}
        className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-neutral-500 transition-colors hover:text-neutral-900 dark:hover:text-neutral-100"
      >
        <ArrowLeft className="size-3.5" />
        Canaux de vente
      </button>

      <header className="mb-5 flex flex-wrap items-center gap-3.5">
        <span
          className={cn(
            'inline-flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/5 p-2 dark:border-white/10',
            appLogoBg(channel.integration),
          )}
        >
          <img src={appLogoSrc(channel.integration, channel.logo ?? undefined)} alt="" className="size-full object-contain" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[18px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-50">
              {channel.name}
            </h2>
            {channel.isDefault ? (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                Par défaut
              </span>
            ) : null}
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-[11px] font-medium',
                channel.connectionState === 'connected' &&
                  'bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300',
                channel.connectionState === 'action_required' &&
                  'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300',
                (channel.connectionState === 'pending' || channel.connectionState === 'soon') &&
                  'bg-neutral-100 text-neutral-500 dark:bg-white/[0.06] dark:text-neutral-400',
              )}
            >
              {CONNECTION_STATE_LABEL[channel.connectionState]}
            </span>
          </div>
          <p className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">
            {INTEGRATION_LABEL[channel.integration] ?? channel.integration} · Boutique{' '}
            {channel.boutique.name} · {channel.ordersCount} commande
            {channel.ordersCount > 1 ? 's' : ''}
          </p>
        </div>
      </header>

      {error ? (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      ) : null}

      {/* ── Connexion de ce canal ─────────────────────────────────────── */}
      <div className={cn(sx.card, 'mb-4')}>
        <h3 className="mb-3 text-[14px] font-semibold text-neutral-900 dark:text-neutral-50">
          Connexion
        </h3>
        {channel.integration === 'manual' ? (
          <p className="text-[13px] text-neutral-600 dark:text-neutral-300">
            Canal manuel : aucune connexion externe. Les commandes sont créées depuis « Créer une
            commande » dans la liste des commandes.
          </p>
        ) : !connection ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-[13px] text-neutral-600 dark:text-neutral-300">
              Aucune connexion liée à ce canal pour le moment. Lancez le flux de connexion pour
              recevoir ses commandes automatiquement.
            </p>
            <Button type="button" onClick={() => navigate(`/app/apps/${channel.integration}`)}>
              Connecter
            </Button>
          </div>
        ) : channel.integration === 'shopify' ? (
          shopifyCard && token ? (
            <StoreCard
              token={token}
              manageApps={canManage}
              store={shopifyCard}
              onChanged={() => void load()}
              onError={setError}
              onDisconnect={setPendingDisconnect}
            />
          ) : (
            <p className="text-[13px] text-neutral-600 dark:text-neutral-300">
              Connexion introuvable côté Shopify (peut-être déconnectée).{' '}
              <Link to="/app/apps/shopify" className="font-medium underline">
                Ouvrir le flux Shopify
              </Link>
            </p>
          )
        ) : (
          <div className="space-y-3">
            {wooRow ? (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-200 px-3.5 py-3 dark:border-white/10">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-semibold text-neutral-900 dark:text-neutral-50">
                    {wooRow.name}
                  </p>
                  <p className="truncate text-[12px] text-neutral-500">{wooRow.externalAccountId}</p>
                  <p className="mt-0.5 text-[12px] text-neutral-500">
                    Dernière synchronisation :{' '}
                    {wooRow.lastSyncAt
                      ? new Date(wooRow.lastSyncAt).toLocaleString('fr-FR')
                      : 'jamais'}
                    {wooRow.lastError ? ` · Erreur : ${wooRow.lastError}` : ''}
                  </p>
                </div>
                <span
                  className={cn(
                    'rounded-md px-2 py-0.5 text-[11.5px] font-medium',
                    STATUS_PILL[wooRow.status] ?? STATUS_PILL.DISCONNECTED,
                  )}
                >
                  {STATUS_LABEL[wooRow.status] ?? wooRow.status}
                </span>
                {wooRow.status !== 'PENDING' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true)
                      syncAppConnection(token!, wooRow.id)
                        .then(() => load())
                        .catch((e: Error) => setError(e.message))
                        .finally(() => setBusy(false))
                    }}
                  >
                    {busy ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="size-3.5" />
                    )}
                    Synchroniser
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={busy}
                  onClick={() => setPendingDisconnect(wooRow)}
                >
                  Déconnecter
                </Button>
              </div>
            ) : (
              <p className="text-[13px] text-neutral-600 dark:text-neutral-300">
                Connexion introuvable (peut-être déconnectée).
              </p>
            )}
            {token ? (
              <WooCommerceMerchantFlow
                token={token}
                manageApps={canManage}
                connected={wooRow?.status === 'CONNECTED'}
                onChanged={() => void load()}
                onError={setError}
              />
            ) : null}
          </div>
        )}
      </div>

      {/* ── Correspondance des étapes transporteur ────────────────────── */}
      <div className={cn(sx.card)}>
        <h3 className="text-[14px] font-semibold text-neutral-900 dark:text-neutral-50">
          Étapes transporteurs
        </h3>
        <p className="mb-4 mt-1 text-[12.5px] text-neutral-500 dark:text-neutral-400">
          Étape que chaque statut du transporteur fait rejoindre aux commandes expédiées (dont
          celles de ce canal) via le compte d’expédition du tenant.
        </p>
        {token ? (
          <CarrierStageMappingSection
            token={token}
            accountId={shipperAccountId}
            accountLabel="Shipper"
            canManage={canManage}
          />
        ) : null}
      </div>

      <Dialog
        open={pendingDisconnect != null}
        onOpenChange={(open) => {
          if (!open) setPendingDisconnect(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Déconnecter cette connexion ?</DialogTitle>
            <DialogDescription>
              {pendingDisconnect
                ? `« ${pendingDisconnect.name || pendingDisconnect.externalAccountId} » ne synchronisera plus ses commandes et produits. L’historique After Lead est conservé, et le canal restera en place (sans connexion).`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingDisconnect(null)}>
              Annuler
            </Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={() => void disconnect()}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              Déconnecter
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
