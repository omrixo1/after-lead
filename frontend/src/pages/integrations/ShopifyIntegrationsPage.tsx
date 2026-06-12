import { ChevronRight, Loader2, Package, RefreshCw, ShieldCheck, ShoppingBag, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useId, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { IntegrationAppCardHeader } from '@/components/integrations/integration-app-card-header'
import { ShopifyBrandBadge } from '@/components/icons/ShopifyLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ShopifyIntegrationsPageLoadingSkeleton } from '@/pages/integrations/integration-app-page-skeleton'
import { AppToastBanner, useAppToast } from '@/hooks/use-app-toast'
import { ApiError } from '@/lib/api'
import {
  listFulfillmentAppSettingsAll,
  type FulfillmentAppSettingsPerStore,
} from '@/lib/app-settings-api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { emitFulfillmentChanged } from '@/lib/fulfillment-events'
import { listInventoryChannelIntegrations, type ChannelIntegrationSummary } from '@/lib/inventory-api'
import {
  deleteShopifyStore,
  listShopifyStores,
  startShopifyOAuth,
  tryNormalizeShopifyDomainDraft,
  type ShopifyStore,
} from '@/lib/shopify-api'
import { invalidateBoutiqueSelectorCaches } from '@/lib/cod-sources-queries'
import {
  getShopifyStoresSessionCache,
  invalidateShopifyStoresSessionCache,
  setShopifyStoresSessionCache,
} from '@/lib/shopify-stores-session-cache'
import { formatShopifyLastSyncLabelFr } from '@/lib/shopify-sync-label'
import { cn } from '@/lib/utils'

const SHOPIFY_FEATURES = [
  {
    icon: ShoppingBag,
    title: 'Commandes & catalogue',
    description: 'Synchronisation des commandes Shopify et du catalogue produits vers l’ERP.',
  },
  {
    icon: Package,
    title: 'Fulfillment',
    description: 'Associez chaque boutique à vos modes de préparation et de livraison.',
  },
  {
    icon: ShieldCheck,
    title: 'Connexion sécurisée',
    description: 'OAuth Shopify — aucun mot de passe stocké dans l’ERP.',
  },
] as const

const fulfillmentModeDisplayLabels: Record<string, string> = {
  FULFILLMENT_CENTER: 'Fulfillment',
  LIVRAISON_EXTERNE: 'Externe',
  LIVRAISON_INTERNE: 'Interne',
  ERP_FULL_SERVICE: 'Complet',
}

function fulfillmentLabelForIntegration(
  channelIntegrationId: string,
  rows: FulfillmentAppSettingsPerStore[],
): { label: string; partner: string | null; confirmation: string | null } {
  const cfg = rows.find((row) => row.channelIntegrationId === channelIntegrationId)
  if (!cfg || cfg.fulfillmentActiveModes.length === 0) {
    return { label: 'Non configuré', partner: null, confirmation: null }
  }
  const mode = cfg.fulfillmentActiveModes[0]
  return {
    label: fulfillmentModeDisplayLabels[mode] ?? mode,
    partner: cfg.fulfillmentCenterPartner ?? cfg.deliveryCompanyPartner ?? null,
    confirmation:
      cfg.fulfillmentCenterConfirmationMode === 'FULFILLMENT_CENTER'
        ? 'FC géré'
        : cfg.fulfillmentCenterConfirmationMode === 'INTERNAL_TEAM'
          ? 'Équipe interne'
          : null,
  }
}

export function ShopifyIntegrationsPage() {
  const deleteDialogTitleId = useId()
  const { token, user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const shopifyOAuthConnected = searchParams.get('connected') === 'true'
  const shopifyOAuthErrorEncoded = searchParams.get('oauth_error')
  const shopifyOAuthShopDomain = searchParams.get('shopDomain')

  const [shopDomainDraft, setShopDomainDraft] = useState('')
  const [shopifyStores, setShopifyStores] = useState<ShopifyStore[]>([])
  const [channelIntegrations, setChannelIntegrations] = useState<ChannelIntegrationSummary[]>([])
  const [fulfillmentSettingsByStore, setFulfillmentSettingsByStore] = useState<
    FulfillmentAppSettingsPerStore[]
  >([])
  const [loading, setLoading] = useState(true)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const [deleteStoreTarget, setDeleteStoreTarget] = useState<ShopifyStore | null>(null)
  const [deleteStoreConfirmText, setDeleteStoreConfirmText] = useState('')
  const [deleteStoreBusy, setDeleteStoreBusy] = useState(false)
  const [deleteStoreError, setDeleteStoreError] = useState<string | null>(null)

  const { toast, showSuccess, showError, dismiss } = useAppToast()

  const shopifyIntegrations = channelIntegrations.filter((i) => i.type === 'SHOPIFY')
  const hasConnectedStore = shopifyIntegrations.length > 0

  const loadShopifyStores = useCallback(
    async (force = false) => {
      if (!token) return
      if (force) {
        invalidateShopifyStoresSessionCache()
        invalidateBoutiqueSelectorCaches()
      }
      else {
        const hit = getShopifyStoresSessionCache()
        if (hit) {
          setShopifyStores(hit)
          return
        }
      }
      const rows = await listShopifyStores(token)
      setShopifyStoresSessionCache(rows)
      setShopifyStores(rows)
    },
    [token],
  )

  const loadChannelIntegrations = useCallback(async () => {
    if (!token) return
    const integrations = await listInventoryChannelIntegrations(token, user?.tenantId)
    setChannelIntegrations(integrations)
  }, [token, user?.tenantId])

  const loadFulfillmentSettings = useCallback(async () => {
    if (!token) return
    try {
      const rows = await listFulfillmentAppSettingsAll(token)
      setFulfillmentSettingsByStore(rows)
    } catch {
      setFulfillmentSettingsByStore([])
    }
  }, [token])

  const reloadAll = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      await Promise.all([loadShopifyStores(false), loadChannelIntegrations(), loadFulfillmentSettings()])
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Chargement impossible.')
    } finally {
      setLoading(false)
    }
  }, [token, loadShopifyStores, loadChannelIntegrations, loadFulfillmentSettings])

  useEffect(() => {
    void reloadAll()
  }, [reloadAll])

  useEffect(() => {
    if (!token) return
    const id = window.setInterval(() => {
      void loadChannelIntegrations()
    }, 60_000)
    return () => window.clearInterval(id)
  }, [token, loadChannelIntegrations])

  useEffect(() => {
    if (!shopifyOAuthErrorEncoded) return
    setConnecting(false)
    const msg = decodeURIComponent(shopifyOAuthErrorEncoded)
    setFeedback({ type: 'err', text: msg })
    showError(msg)
    sessionStorage.removeItem('erp:shopify-oauth-pending')
    const next = new URLSearchParams(searchParams)
    next.delete('oauth_error')
    setSearchParams(next, { replace: true })
  }, [shopifyOAuthErrorEncoded, searchParams, setSearchParams, showError])

  useEffect(() => {
    if (!shopifyOAuthConnected) return
    let cancelled = false
    sessionStorage.removeItem('erp:shopify-oauth-pending')
    setConnecting(false)
    const domain = shopifyOAuthShopDomain
    const okMsg = domain
      ? `Boutique connectée : ${decodeURIComponent(domain)}`
      : 'Boutique Shopify connectée.'
    setFeedback({ type: 'ok', text: okMsg })
    showSuccess(okMsg)
    invalidateShopifyStoresSessionCache()
    invalidateBoutiqueSelectorCaches()
    const next = new URLSearchParams(searchParams)
    next.delete('connected')
    next.delete('shopDomain')
    setSearchParams(next, { replace: true })
    void (async () => {
      try {
        await loadShopifyStores(true)
        await loadChannelIntegrations()
        await loadFulfillmentSettings()
      } catch {
        if (!cancelled) showError('Connexion OK, mais le rechargement a échoué.')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    shopifyOAuthConnected,
    shopifyOAuthShopDomain,
    searchParams,
    setSearchParams,
    loadShopifyStores,
    loadChannelIntegrations,
    loadFulfillmentSettings,
    showSuccess,
    showError,
  ])

  useEffect(() => {
    if (shopifyOAuthConnected) return
    if (sessionStorage.getItem('erp:shopify-oauth-pending') !== '1') return
    sessionStorage.removeItem('erp:shopify-oauth-pending')
    setConnecting(false)
    setFeedback({
      type: 'err',
      text: 'Connexion Shopify interrompue ou refusée. Réessayez.',
    })
    invalidateShopifyStoresSessionCache()
    invalidateBoutiqueSelectorCaches()
    void loadShopifyStores(true)
    void loadChannelIntegrations()
  }, [shopifyOAuthConnected, loadShopifyStores, loadChannelIntegrations])

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault()
    if (!token || !shopDomainDraft.trim()) return
    setFeedback(null)
    setError(null)

    const normalizedDraft = tryNormalizeShopifyDomainDraft(shopDomainDraft.trim())
    if (
      normalizedDraft &&
      shopifyStores.some((s) => s.shopDomain === normalizedDraft && s.isActive)
    ) {
      const msg = 'Cette boutique est déjà connectée.'
      setFeedback({ type: 'err', text: msg })
      return
    }

    setConnecting(true)
    try {
      const { authUrl } = await startShopifyOAuth(token, shopDomainDraft.trim())
      invalidateShopifyStoresSessionCache()
      invalidateBoutiqueSelectorCaches()
      sessionStorage.setItem('erp:shopify-oauth-pending', '1')
      window.location.assign(authUrl)
      window.setTimeout(() => setConnecting(false), 3000)
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Impossible de lancer la connexion à Shopify.'
      setFeedback({ type: 'err', text: msg })
      setConnecting(false)
    }
  }

  function storeDisplayName(store: ShopifyStore) {
    return store.storeName?.trim() || store.shopDomain
  }

  function deleteStorePhrase(store: ShopifyStore) {
    return `delete ${storeDisplayName(store)}`
  }

  function closeDeleteStoreModal() {
    if (deleteStoreBusy) return
    setDeleteStoreTarget(null)
    setDeleteStoreConfirmText('')
    setDeleteStoreError(null)
  }

  async function confirmDeleteStore() {
    if (!token || !deleteStoreTarget || deleteStoreBusy) return
    const expected = deleteStorePhrase(deleteStoreTarget).trim().toLowerCase()
    if (deleteStoreConfirmText.trim().toLowerCase() !== expected) {
      setDeleteStoreError(`Saisissez exactement: ${deleteStorePhrase(deleteStoreTarget)}`)
      return
    }
    setDeleteStoreBusy(true)
    setDeleteStoreError(null)
    try {
      await deleteShopifyStore(token, deleteStoreTarget.id, user?.tenantId ?? deleteStoreTarget.tenantId)
      showSuccess(`Boutique supprimée : ${storeDisplayName(deleteStoreTarget)}`)
      closeDeleteStoreModal()
      await loadShopifyStores(true)
      await loadChannelIntegrations()
      await loadFulfillmentSettings()
      emitFulfillmentChanged()
    } catch (err) {
      setDeleteStoreError(err instanceof ApiError ? err.message : 'Suppression impossible.')
    } finally {
      setDeleteStoreBusy(false)
    }
  }

  return (
    <>
      <AppToastBanner toast={toast} onDismiss={dismiss} />

      <article className={cn(academyCard)}>
        {loading ? (
          <ShopifyIntegrationsPageLoadingSkeleton />
        ) : (
          <>
        <IntegrationAppCardHeader
          icon={<ShopifyBrandBadge size="header" />}
          title="Shopify"
          description="Connectez votre boutique Shopify pour synchroniser commandes, stock et fulfillment."
          status={
            <Badge
              variant="outline"
              className={cn(
                'rounded-md border px-2 py-0.5 text-xs font-medium',
                hasConnectedStore &&
                  'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:border-[#166534] dark:bg-[#14532D]/30 dark:text-[#86EFAC]',
                !hasConnectedStore &&
                  'border-[#E5E7EB] bg-[#F9FAFB] text-[#6B7280] dark:border-border dark:bg-muted/30',
              )}
            >
              {hasConnectedStore ? 'Actif' : 'Non connecté'}
            </Badge>
          }
        />

        <div className="space-y-5 px-5 py-5">
          {error ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
              <p>{error}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 shrink-0 border-red-300 bg-white dark:border-red-800 dark:bg-transparent"
                onClick={() => void reloadAll()}
              >
                <RefreshCw className="mr-1 size-3.5" aria-hidden />
                Réessayer
              </Button>
            </div>
          ) : null}

            <>
              <ul className="grid gap-3">
                {SHOPIFY_FEATURES.map(({ icon: Icon, title, description }) => (
                  <li
                    key={title}
                    className="flex gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/80 px-4 py-3 dark:border-border dark:bg-muted/15"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-white text-[#4a7c2c] shadow-sm ring-1 ring-[#E5E7EB]/80 dark:bg-card dark:ring-border">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">{title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                        {description}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>

              <form onSubmit={handleConnect} className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <label className="text-[11px] font-medium text-[#1F2937] dark:text-foreground" htmlFor="shopify-domain">
                    Domaine Shopify
                  </label>
                  <Input
                    id="shopify-domain"
                    placeholder="ex. ma-boutique.myshopify.com"
                    value={shopDomainDraft}
                    onChange={(e) => setShopDomainDraft(e.target.value)}
                    className="h-10 rounded-lg border-[#E5E7EB] font-mono text-sm dark:border-border"
                    autoComplete="off"
                    required
                  />
                </div>
                <Button
                  type="submit"
                  className={cn(academyPrimarySolidButtonClass, 'h-10 shrink-0 px-5 font-medium')}
                  disabled={connecting || !shopDomainDraft.trim() || !token}
                >
                  {connecting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      Redirection…
                    </>
                  ) : (
                    'Connecter la boutique →'
                  )}
                </Button>
              </form>

              {feedback ? (
                <p
                  className={cn('text-sm', feedback.type === 'ok' ? 'text-[#2E7D32]' : 'text-destructive')}
                  role={feedback.type === 'err' ? 'alert' : 'status'}
                >
                  {feedback.text}
                </p>
              ) : null}

              <div className="space-y-2 border-t border-[#E5E7EB] pt-4 dark:border-border">
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B7280] dark:text-muted-foreground">
                  Boutiques liées
                </p>
                {shopifyIntegrations.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/80 px-3 py-4 text-center text-xs text-[#6B7280] dark:border-border dark:bg-muted/20 dark:text-muted-foreground">
                    Aucune boutique liée.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {shopifyIntegrations.map((integration) => {
                      const store = shopifyStores.find(
                        (s) =>
                          s.shopDomain.trim().toLowerCase() ===
                          (integration.shopDomain ?? '').trim().toLowerCase(),
                      )
                      const ff = fulfillmentLabelForIntegration(integration.id, fulfillmentSettingsByStore)
                      return (
                        <li
                          key={integration.id}
                          className="rounded-lg border border-[#95BF47]/45 bg-gradient-to-b from-[#f4faf6] to-white px-3.5 py-3 text-sm shadow-[0_1px_2px_rgba(90,143,58,0.07)] dark:border-[#95BF47]/35 dark:from-primary/10 dark:to-card dark:shadow-none"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <p className="font-medium text-[#1F2937] dark:text-foreground">
                                {store?.storeName || integration.name}
                              </p>
                              <p className="font-mono text-xs text-[#6B7280] dark:text-muted-foreground">
                                {integration.shopDomain || store?.shopDomain || 'Domaine indisponible'}
                              </p>
                              <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                                {formatShopifyLastSyncLabelFr(integration.lastSyncAt)}
                              </p>
                              <p className="text-xs text-[#1F2937] dark:text-foreground">
                                Fulfillment: <span className="font-semibold">{ff.label}</span>
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <Button type="button" variant="outline" size="sm" className="rounded-lg" asChild>
                                <Link to="/settings/fulfillment">
                                  Fulfillment
                                  <ChevronRight className="size-3.5" aria-hidden />
                                </Link>
                              </Button>
                              {store ? (
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="sm"
                                  className="shrink-0 rounded-lg"
                                  onClick={() => {
                                    setDeleteStoreTarget(store)
                                    setDeleteStoreConfirmText('')
                                    setDeleteStoreError(null)
                                  }}
                                >
                                  <Trash2 className="size-3.5" aria-hidden />
                                  <span className="sr-only">Supprimer</span>
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </>
        </div>
          </>
        )}
      </article>

      {deleteStoreTarget ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={closeDeleteStoreModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={deleteDialogTitleId}
            className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h2 id={deleteDialogTitleId} className="text-lg font-semibold text-[#1F2937] dark:text-foreground">
                Supprimer cette boutique
              </h2>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                Cette action désactive <strong>{storeDisplayName(deleteStoreTarget)}</strong>.
              </p>
            </div>
            <div className="space-y-3 px-5 py-4">
              <p className="text-sm text-[#1F2937] dark:text-foreground">
                Confirmez en tapant:{' '}
                <code className="rounded bg-muted px-1 py-0.5">{deleteStorePhrase(deleteStoreTarget)}</code>
              </p>
              <Input
                value={deleteStoreConfirmText}
                onChange={(e) => setDeleteStoreConfirmText(e.target.value)}
                placeholder={deleteStorePhrase(deleteStoreTarget)}
                disabled={deleteStoreBusy}
                className="h-10 rounded-lg"
              />
              {deleteStoreError ? (
                <p className="text-sm text-destructive" role="alert">
                  {deleteStoreError}
                </p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/30">
              <Button type="button" variant="outline" className="rounded-lg" onClick={closeDeleteStoreModal} disabled={deleteStoreBusy}>
                Annuler
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="rounded-lg"
                onClick={() => void confirmDeleteStore()}
                disabled={
                  deleteStoreBusy ||
                  deleteStoreConfirmText.trim().toLowerCase() !==
                    deleteStorePhrase(deleteStoreTarget).trim().toLowerCase()
                }
              >
                {deleteStoreBusy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Suppression…
                  </>
                ) : (
                  <>
                    <Trash2 className="size-4" aria-hidden />
                    Supprimer
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
