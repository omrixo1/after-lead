import { ChevronRight, Loader2, Store, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useId, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { ShopifyLogo } from '@/components/icons/ShopifyLogo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError } from '@/lib/api'
import { listFulfillmentAppSettingsAll, type FulfillmentAppSettingsPerStore } from '@/lib/app-settings-api'
import { academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { emitFulfillmentChanged } from '@/lib/fulfillment-events'
import {
  CHANNEL_INTEGRATIONS_STALE_MS,
  channelIntegrationsQueryKey,
  listInventoryChannelIntegrations,
} from '@/lib/inventory-api'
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
import { cn } from '@/lib/utils'

import { formatShopifyLastSyncLabelFr, SettingsSectionLoader, settingsCardBodyClass, settingsCardHeaderClass, settingsCardHeaderTextClass, settingsFormShellWideClass, settingsInputClass, settingsPanelClass } from './settings-shared'
import {
  fulfillmentModeDisplayLabels,
  SETTINGS_FULFILLMENT_CHANNEL_PREFILL_KEY,
  SETTINGS_SECTION_SLUG_BY_ID,
  type CommercePlatformId,
  type FulfillmentModeId,
  type SettingsSection,
} from './settings-types'

type SettingsIntegrationsTabProps = {
  singleSection?: SettingsSection
  onNavigateSection?: (section: SettingsSection) => void
}

export function SettingsIntegrationsTab({
  singleSection,
  onNavigateSection,
}: SettingsIntegrationsTabProps) {
  const { user, token } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const emailId = useId()
  const queryClient = useQueryClient()
  const tenantId = user?.tenantId?.trim() || undefined

  const shopifyOAuthConnected = searchParams.get('connected') === 'true'
  const shopifyOAuthErrorEncoded = searchParams.get('oauth_error')
  const shopifyOAuthShopDomain = searchParams.get('shopDomain')

  const [shopDomainDraft, setShopDomainDraft] = useState('')
  const [shopifyStores, setShopifyStores] = useState<ShopifyStore[]>([])
  const [shopifyLoading, setShopifyLoading] = useState(true)
  const [shopifyBusy, setShopifyBusy] = useState(false)
  const [shopifyFeedback, setShopifyFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [integrationsPlatform, setIntegrationsPlatform] = useState<CommercePlatformId>('shopify')
  const [deleteStoreTarget, setDeleteStoreTarget] = useState<ShopifyStore | null>(null)
  const [deleteStoreConfirmText, setDeleteStoreConfirmText] = useState('')
  const [deleteStoreBusy, setDeleteStoreBusy] = useState(false)
  const [deleteStoreError, setDeleteStoreError] = useState<string | null>(null)
  const [fulfillmentSettingsByStore, setFulfillmentSettingsByStore] = useState<FulfillmentAppSettingsPerStore[]>([])

  const integrationsQ = useQuery({
    queryKey: channelIntegrationsQueryKey(tenantId),
    queryFn: () => listInventoryChannelIntegrations(token!, tenantId),
    enabled: Boolean(token),
    staleTime: CHANNEL_INTEGRATIONS_STALE_MS,
    refetchOnWindowFocus: false,
    refetchInterval: 60_000,
  })
  const channelIntegrations = integrationsQ.data ?? []

  const refetchIntegrations = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: channelIntegrationsQueryKey(tenantId) })
  }, [queryClient, tenantId])

  const loadShopifyStores = useCallback(async (force = false) => {
    if (!token) return
    if (force) {
      invalidateShopifyStoresSessionCache()
      invalidateBoutiqueSelectorCaches(queryClient, tenantId)
    }
    if (!force) {
      const hit = getShopifyStoresSessionCache()
      if (hit && hit.length > 0) {
        setShopifyStores(hit)
        setShopifyLoading(false)
        return
      }
    }
    setShopifyLoading(true)
    try {
      const rows = await listShopifyStores(token)
      setShopifyStoresSessionCache(rows)
      setShopifyStores(rows)
    } catch (e) {
      setShopifyFeedback({
        type: 'err',
        text: e instanceof ApiError ? e.message : 'Chargement des boutiques Shopify impossible.',
      })
    } finally {
      setShopifyLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (!token) return
    if (shopifyOAuthConnected) return
    void loadShopifyStores(false)
  }, [token, loadShopifyStores, shopifyOAuthConnected])

  useEffect(() => {
    if (!token) return
    void (async () => {
      try {
        const rows = await listFulfillmentAppSettingsAll(token)
        setFulfillmentSettingsByStore(rows)
      } catch {
        setFulfillmentSettingsByStore([])
      }
    })()
  }, [token])

  useEffect(() => {
    if (!shopifyOAuthErrorEncoded) return
    setShopifyBusy(false)
    setIntegrationsPlatform('shopify')
    setShopifyFeedback({ type: 'err', text: decodeURIComponent(shopifyOAuthErrorEncoded) })
    sessionStorage.removeItem('erp:shopify-oauth-pending')
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.delete('oauth_error')
      if (!singleSection) next.set('section', SETTINGS_SECTION_SLUG_BY_ID.integrations)
      return next
    }, { replace: true })
  }, [shopifyOAuthErrorEncoded, setSearchParams, singleSection])

  useEffect(() => {
    if (!shopifyOAuthConnected || !token) return
    let cancelled = false
    sessionStorage.removeItem('erp:shopify-oauth-pending')
    setShopifyBusy(false)
    setIntegrationsPlatform('shopify')
    const domain = shopifyOAuthShopDomain
    setShopifyFeedback({
      type: 'ok',
      text: domain ? `Boutique connectée : ${domain}` : 'Boutique Shopify connectée.',
    })
    invalidateShopifyStoresSessionCache()
    invalidateBoutiqueSelectorCaches(queryClient, tenantId)
    void (async () => {
      try {
        await loadShopifyStores(true)
        await refetchIntegrations()
      } finally {
        if (cancelled) return
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev)
          if (next.get('connected') !== 'true') return next
          next.delete('connected')
          next.delete('shopDomain')
          if (!singleSection) next.set('section', SETTINGS_SECTION_SLUG_BY_ID.integrations)
          return next
        }, { replace: true })
      }
    })()
    return () => { cancelled = true }
  }, [token, shopifyOAuthConnected, shopifyOAuthShopDomain, setSearchParams, loadShopifyStores, refetchIntegrations, singleSection])

  useEffect(() => {
    if (!token || shopifyOAuthConnected) return
    if (sessionStorage.getItem('erp:shopify-oauth-pending') !== '1') return
    sessionStorage.removeItem('erp:shopify-oauth-pending')
    setShopifyBusy(false)
    setIntegrationsPlatform('shopify')
    setShopifyFeedback({ type: 'ok', text: 'Boutique connectée. Synchronisation des données…' })
    invalidateShopifyStoresSessionCache()
    invalidateBoutiqueSelectorCaches(queryClient, tenantId)
    void (async () => {
      await loadShopifyStores(true)
      await refetchIntegrations()
    })()
  }, [token, shopifyOAuthConnected, loadShopifyStores, refetchIntegrations, queryClient, tenantId])

  async function handleShopifyConnect(e: React.FormEvent) {
    e.preventDefault()
    if (!token || !shopDomainDraft.trim()) return
    setShopifyFeedback(null)
    const normalizedDraft = tryNormalizeShopifyDomainDraft(shopDomainDraft.trim())
    if (normalizedDraft && shopifyStores.some((s) => s.shopDomain === normalizedDraft && s.isActive)) {
      setShopifyFeedback({ type: 'err', text: 'Cette boutique est déjà dans la liste des boutiques connectées.' })
      return
    }
    setShopifyBusy(true)
    try {
      const { authUrl } = await startShopifyOAuth(token, shopDomainDraft.trim())
      invalidateShopifyStoresSessionCache()
      invalidateBoutiqueSelectorCaches(queryClient, tenantId)
      sessionStorage.setItem('erp:shopify-oauth-pending', '1')
      window.location.assign(authUrl)
      window.setTimeout(() => setShopifyBusy(false), 3000)
    } catch (err) {
      setShopifyFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Impossible de lancer la connexion à Shopify.',
      })
      setShopifyBusy(false)
    }
  }

  function storeDisplayName(store: ShopifyStore) {
    return store.storeName?.trim() || store.shopDomain
  }

  function fulfillmentLabelByIntegrationId(channelIntegrationId: string) {
    const cfg = fulfillmentSettingsByStore.find((row) => row.channelIntegrationId === channelIntegrationId)
    if (!cfg || cfg.fulfillmentActiveModes.length === 0) {
      return { label: 'Non configure', partner: null, confirmation: null }
    }
    const mode = cfg.fulfillmentActiveModes[0]
    return {
      label: fulfillmentModeDisplayLabels[mode as FulfillmentModeId] ?? mode,
      partner: cfg.fulfillmentCenterPartner ?? cfg.deliveryCompanyPartner ?? null,
      confirmation:
        cfg.fulfillmentCenterConfirmationMode === 'FULFILLMENT_CENTER'
          ? 'FC gere'
          : cfg.fulfillmentCenterConfirmationMode === 'INTERNAL_TEAM'
            ? 'Equipe interne'
            : null,
    }
  }

  function deleteStorePhrase(store: ShopifyStore) {
    return `delete ${storeDisplayName(store)}`
  }

  function openDeleteStoreModal(store: ShopifyStore) {
    setDeleteStoreTarget(store)
    setDeleteStoreConfirmText('')
    setDeleteStoreError(null)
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
      setShopifyFeedback({ type: 'ok', text: `Boutique supprimée : ${storeDisplayName(deleteStoreTarget)}` })
      closeDeleteStoreModal()
      await loadShopifyStores(true)
      await refetchIntegrations()
      try {
        const rows = await listFulfillmentAppSettingsAll(token)
        setFulfillmentSettingsByStore(rows)
      } catch {
        setFulfillmentSettingsByStore([])
      }
      emitFulfillmentChanged()
    } catch (err) {
      setDeleteStoreError(err instanceof ApiError ? err.message : 'Suppression impossible.')
    } finally {
      setDeleteStoreBusy(false)
    }
  }

  function configureFulfillment(integrationId: string) {
    sessionStorage.setItem(SETTINGS_FULFILLMENT_CHANNEL_PREFILL_KEY, integrationId)
    onNavigateSection?.('fulfillment')
  }

  return (
    <>
{deleteStoreTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          role="presentation"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={closeDeleteStoreModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${emailId}-delete-store-title`}
            className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h2 id={`${emailId}-delete-store-title`} className="text-lg font-semibold text-[#1F2937] dark:text-foreground">
                Supprimer cette boutique
              </h2>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                Cette action désactive <strong>{storeDisplayName(deleteStoreTarget)}</strong>.
              </p>
            </div>
            <div className="space-y-3 px-5 py-4">
              <p className="text-sm text-[#1F2937] dark:text-foreground">
                Confirmez en tapant: <code className="rounded bg-muted px-1 py-0.5">{deleteStorePhrase(deleteStoreTarget)}</code>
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
                onClick={confirmDeleteStore}
                disabled={deleteStoreBusy || deleteStoreConfirmText.trim().toLowerCase() !== deleteStorePhrase(deleteStoreTarget).trim().toLowerCase()}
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
<article className={settingsPanelClass}>
            <header className={settingsCardHeaderClass}>
              <p className={settingsCardHeaderTextClass}>
                Configuration des boutiques connectees a l&apos;ERP.
              </p>
            </header>
            <div className={cn(settingsCardBodyClass, settingsFormShellWideClass, 'space-y-4')}>
              <>
                  <section
                    className="space-y-2"
                    aria-labelledby="integrations-platform-heading"
                  >
                    <div id="integrations-platform-heading" />
                    <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Plateformes disponibles">
                      <button
                        type="button"
                        aria-pressed
                        onClick={() => setIntegrationsPlatform('shopify')}
                        className={cn(
                          'flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F8F9FA] dark:focus-visible:ring-offset-background sm:gap-3 sm:px-3.5',
                          shopifyStores.length > 0
                            ? 'border-[#86EFAC] bg-[#F0FDF4] shadow-[0_1px_2px_rgba(22,163,74,0.12)] hover:border-[#4ADE80] dark:border-[#166534] dark:bg-[#14532D]/20 dark:hover:bg-[#14532D]/30'
                            : 'border-[#95BF47]/50 bg-gradient-to-b from-[#f4faf6] to-white shadow-sm dark:from-primary/10 dark:to-card dark:border-[#95BF47]/35',
                        )}
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-[#95BF47]/18 text-[#4a7c2c] dark:bg-[#95BF47]/22 dark:text-[#CBD5E1]">
                          <ShopifyLogo className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">Shopify</p>
                          <p className="truncate text-[11px] leading-snug text-[#6B7280] dark:text-muted-foreground">
                            <code className="rounded border border-[#E5E7EB] bg-white px-1 py-px font-mono dark:border-border dark:bg-background">
                              *.myshopify.com
                            </code>
                            <span className="text-[#9CA3AF]"> · </span>
                            Connexion sécurisée
                          </p>
                        </div>
                      </button>
                      <div
                        className="flex min-h-11 items-center gap-2.5 rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/60 px-3 py-2 dark:border-border dark:bg-muted/15 sm:px-3.5"
                        aria-hidden
                      >
                        <Store className="size-4 shrink-0 text-[#9CA3AF] dark:text-muted-foreground" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <span className="text-sm font-medium text-[#6B7280] dark:text-muted-foreground">Autres</span>
                          <span className="ml-1.5 text-[11px] text-[#9CA3AF] dark:text-muted-foreground/90">
                            Bientot.
                          </span>
                        </div>
                      </div>
                    </div>
                  </section>

              {integrationsPlatform === 'shopify' ? (
                <section
                  className="space-y-3 rounded-lg border border-[#E5E7EB] bg-white p-4 dark:border-border dark:bg-card"
                  aria-label="Connexion boutique Shopify"
                >
                  <form onSubmit={handleShopifyConnect} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <label className="text-xs font-medium text-[#1F2937] dark:text-foreground" htmlFor="shopify-domain">
                        Domaine
                      </label>
                      <Input
                        id="shopify-domain"
                        placeholder="ex. ma-boutique.myshopify.com"
                        value={shopDomainDraft}
                        onChange={(e) => setShopDomainDraft(e.target.value)}
                        className={cn(settingsInputClass, 'font-mono')}
                        autoComplete="off"
                        required
                      />
                    </div>
                    <Button
                      type="submit"
                      className={cn(academyPrimarySolidButtonClass, 'h-9 shrink-0 px-4 font-medium')}
                      disabled={shopifyBusy || !shopDomainDraft.trim()}
                    >
                      {shopifyBusy ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden />
                          Redirection…
                        </>
                      ) : (
                        'Connecter la boutique'
                      )}
                    </Button>
                  </form>
                  {shopifyFeedback ? (
                    <p
                      className={cn('text-sm', shopifyFeedback.type === 'ok' ? 'text-[#2E7D32]' : 'text-destructive')}
                      role={shopifyFeedback.type === 'err' ? 'alert' : 'status'}
                    >
                      {shopifyFeedback.text}
                    </p>
                  ) : null}
                  <div className="space-y-2 border-t border-[#E5E7EB] pt-3.5 dark:border-border">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B7280] dark:text-muted-foreground">
                      Liées
                    </p>
                    {shopifyLoading ? (
                      <SettingsSectionLoader className="min-h-[min(20vh,160px)]" />
                    ) : channelIntegrations.filter((i) => i.type === 'SHOPIFY').length === 0 ? (
                      <p className="rounded-lg border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/80 px-3 py-4 text-center text-xs text-[#6B7280] dark:border-border dark:bg-muted/20 dark:text-muted-foreground">
                        Aucune boutique liée.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {channelIntegrations
                          .filter((integration) => integration.type === 'SHOPIFY')
                          .map((integration) => {
                            const store = shopifyStores.find(
                              (s) =>
                                s.shopDomain.trim().toLowerCase() ===
                                (integration.shopDomain ?? '').trim().toLowerCase(),
                            )
                            const ff = fulfillmentLabelByIntegrationId(integration.id)
                            return (
                              <li
                                key={integration.id}
                                className="rounded-lg border border-[#95BF47]/45 bg-gradient-to-b from-[#f4faf6] to-white px-3.5 py-3 text-sm shadow-[0_1px_2px_rgba(90,143,58,0.07)] transition-colors hover:border-[#95BF47]/60 hover:from-[#edf7f0] dark:border-[#95BF47]/35 dark:from-primary/10 dark:to-card dark:shadow-none dark:hover:border-[#95BF47]/45 dark:hover:from-primary/15"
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
                                    {ff.partner ? (
                                      <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                                        Partenaire: {ff.partner}
                                      </p>
                                    ) : null}
                                    {ff.confirmation ? (
                                      <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                                        Confirmation: {ff.confirmation}
                                      </p>
                                    ) : null}
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="rounded-lg"
                                      onClick={() => {
                                        configureFulfillment(integration.id)
                                      }}
                                    >
                                      Configurer
                                      <ChevronRight className="size-3.5" aria-hidden />
                                    </Button>
                                    {store ? (
                                      <Button
                                        type="button"
                                        variant="destructive"
                                        size="sm"
                                        className="shrink-0 rounded-lg"
                                        onClick={() => openDeleteStoreModal(store)}
                                      >
                                        <Trash2 className="size-3.5" aria-hidden />
                                        Supprimer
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
                </section>
              ) : (
                <div
                  className="flex flex-col items-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#FAFAFA]/50 px-4 py-7 text-center dark:border-border dark:bg-muted/15"
                  role="status"
                >
                  <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-[#E5E7EB]/80 text-[#9CA3AF] dark:bg-muted dark:text-muted-foreground">
                    <Store className="size-5" aria-hidden />
                  </div>
                  <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">Choisir une plateforme</p>
                  <p className="mt-1 max-w-xs text-xs leading-snug text-[#6B7280] dark:text-muted-foreground">
                    Pour afficher la connexion et les boutiques liées.
                  </p>
                </div>
              )}
              </>
            </div>
          </article>
    </>
  )
}
