import {
  Check,
  ChevronDown,
  Loader2,
  Package,
  ShieldCheck,
  ShoppingBag,
  Store,
  UserRound,
} from 'lucide-react'
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { FulfillmentCostSettingsBlock } from '@/components/settings/FulfillmentCostSettingsBlock'
import { HrRemunerationSettingsBlock } from '@/components/settings/HrRemunerationSettingsBlock'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton, SkeletonCard, SkeletonText } from '@/components/ui/Skeleton'
import { ApiError } from '@/lib/api'
import {
  getFulfillmentChangeImpact,
  getFulfillmentAppSettings,
  listFulfillmentAppSettingsAll,
  patchFulfillmentAppSettings,
  type FulfillmentChangeImpact,
  type FulfillmentMode,
  type FulfillmentAppSettingsPerStore,
} from '@/lib/app-settings-api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { deliveryCompanyDisplayName, deliveryCompanyOptions } from '@/lib/fulfillment-partner-labels'
import { emitFulfillmentChanged } from '@/lib/fulfillment-events'
import { INTEGRATIONS_SHOPIFY_PATH } from '@/lib/integrations-platforms'
import {
  CHANNEL_INTEGRATIONS_STALE_MS,
  channelIntegrationsQueryKey,
  listInventoryChannelIntegrations,
} from '@/lib/inventory-api'
import { sessionCacheGet, sessionCacheSet } from '@/lib/session-data-cache'
import { listAdmins } from '@/lib/users-api'
import { cn } from '@/lib/utils'
import { useQuery } from '@tanstack/react-query'

import {
  buildFulfillmentDeactivateBlockMessage,
  fcConfirmationHandlingOptions,
  FULFILLMENT_SELECTION_LIMIT,
  fulfillmentCenterOptions,
  fulfillmentModeDisplayLabels,
  SETTINGS_FULFILLMENT_CHANNEL_PREFILL_KEY,
  SETTINGS_INTERNAL_DELIVERY_TEAM_CACHE_NS,
  type FulfillmentModeId,
  type SettingsSection,
} from './settings-types'

const fulfillmentModeCards: Array<{
  id: FulfillmentModeId
  title: string
  description: string
  flow: string
  icon: ReactNode
  disabled?: boolean
}> = [
  {
    id: 'FULFILLMENT_CENTER',
    title: fulfillmentModeDisplayLabels.FULFILLMENT_CENTER,
    description: 'Entrepot externe. Suivi stock ERP desactive pour les commandes associees.',
    flow: 'received -> sent_to_fc -> fc_confirmed -> shipped -> delivered',
    icon: <Package className="size-4 text-[#1F2937]" aria-hidden />,
  },
  {
    id: 'LIVRAISON_EXTERNE',
    title: fulfillmentModeDisplayLabels.LIVRAISON_EXTERNE,
    description: 'Stock gere en interne, livraison via transporteur tiers.',
    flow: 'received -> confirmed -> picking -> packed -> handed_to_carrier -> shipped -> delivered',
    icon: <ShoppingBag className="size-4 text-[#1F2937]" aria-hidden />,
  },
  {
    id: 'LIVRAISON_INTERNE',
    title: fulfillmentModeDisplayLabels.LIVRAISON_INTERNE,
    description: 'Stock + livraison operes par vos equipes internes.',
    flow: 'received -> confirmed -> picking -> packed -> assigned_to_driver -> out_for_delivery -> delivered',
    icon: <UserRound className="size-4 text-[#1F2937]" aria-hidden />,
  },
  {
    id: 'ERP_FULL_SERVICE',
    title: fulfillmentModeDisplayLabels.ERP_FULL_SERVICE,
    description: 'Nous gerons tout: stockage, preparation, expedition et suivi de livraison.',
    flow: 'received -> prioritized -> prepared -> shipped -> delivered',
    icon: <ShieldCheck className="size-4 text-[#1F2937]" aria-hidden />,
    disabled: true,
  },
]

type SettingsFulfillmentTabProps = {
  activeSection: 'fulfillment' | 'hr_remuneration'
  singleSection?: SettingsSection
  onNavigateSection?: (section: SettingsSection) => void
}

export function SettingsFulfillmentTab({
  activeSection,
  onNavigateSection,
}: SettingsFulfillmentTabProps) {
  const { user, token } = useAuth()
  const tenantId = user?.tenantId?.trim() || undefined

  const integrationsQ = useQuery({
    queryKey: channelIntegrationsQueryKey(tenantId),
    queryFn: () => listInventoryChannelIntegrations(token!, tenantId),
    enabled: Boolean(token),
    staleTime: CHANNEL_INTEGRATIONS_STALE_MS,
    refetchOnWindowFocus: false,
  })
  const channelIntegrations = integrationsQ.data ?? []

  const [selectedFulfillmentModes, setSelectedFulfillmentModes] = useState<Set<FulfillmentModeId>>(
    new Set(),
  )
  const [activeConfigMode, setActiveConfigMode] = useState<FulfillmentModeId>('FULFILLMENT_CENTER')
  const [selectedFulfillmentCenterId, setSelectedFulfillmentCenterId] = useState<string>(
    fulfillmentCenterOptions[0]?.id ?? '',
  )
  const [selectedFcConfirmationMode, setSelectedFcConfirmationMode] = useState<
    'INTERNAL_TEAM' | 'FULFILLMENT_CENTER' | ''
  >('INTERNAL_TEAM')
  const [pendingFulfillmentCenterId, setPendingFulfillmentCenterId] = useState<string | null>(null)
  const [pendingDeliveryCompanyId, setPendingDeliveryCompanyId] = useState<string | null>(null)
  const [pendingFulfillmentImpact, setPendingFulfillmentImpact] = useState<{
    nextModes: FulfillmentModeId[]
    impact: FulfillmentChangeImpact
    headlineModeLabel: string
    focusModeId?: FulfillmentModeId
  } | null>(null)
  const [fulfillmentFcBannerCount, setFulfillmentFcBannerCount] = useState<number | null>(null)
  const [pendingFcConfirmationMode, setPendingFcConfirmationMode] = useState<
    'INTERNAL_TEAM' | 'FULFILLMENT_CENTER' | null
  >(null)
  const [selectedDeliveryCompanyId, setSelectedDeliveryCompanyId] = useState<string>('')
  const [fulfillmentSelectionError, setFulfillmentSelectionError] = useState<string | null>(null)
  const [internalDeliveryTeamAssigned, setInternalDeliveryTeamAssigned] = useState<boolean | null>(
    null,
  )
  const [internalDeliveryTeamLoading, setInternalDeliveryTeamLoading] = useState(false)
  const [selectedFulfillmentChannelIntegrationId, setSelectedFulfillmentChannelIntegrationId] =
    useState<string>('')
  const [, setFulfillmentSettingsByStore] = useState<
    FulfillmentAppSettingsPerStore[]
  >([])
  const [fulfillmentStoreConfigLoading, setFulfillmentStoreConfigLoading] = useState(false)
  const [fulfillmentModesBusy, setFulfillmentModesBusy] = useState(false)
  const fulfillmentStoreLoadGenRef = useRef(0)

  useEffect(() => {
    const prefill = sessionStorage.getItem(SETTINGS_FULFILLMENT_CHANNEL_PREFILL_KEY)
    if (prefill) {
      sessionStorage.removeItem(SETTINGS_FULFILLMENT_CHANNEL_PREFILL_KEY)
      setSelectedFulfillmentChannelIntegrationId(prefill)
      return
    }
    setSelectedFulfillmentChannelIntegrationId((prev) => {
      if (prev && channelIntegrations.some((i) => i.id === prev)) return prev
      return channelIntegrations[0]?.id ?? ''
    })
  }, [channelIntegrations])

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

  const saveFulfillmentSettings = useCallback(
    async (
      modes: FulfillmentModeId[],
      centerId: string,
      fcConfirmationMode: 'INTERNAL_TEAM' | 'FULFILLMENT_CENTER' | '',
      deliveryCompanyId: string,
      options?: { silent?: boolean; throwOnError?: boolean },
    ) => {
      if (!token) return
      try {
        await patchFulfillmentAppSettings(token, {
          fulfillmentActiveModes: modes as FulfillmentMode[],
          fulfillmentCenterPartner: centerId,
          fulfillmentCenterConfirmationMode: fcConfirmationMode || undefined,
          deliveryCompanyPartner: deliveryCompanyId,
        }, {
          channelIntegrationId: selectedFulfillmentChannelIntegrationId || undefined,
        })
        emitFulfillmentChanged()
        if (!options?.silent) {
          setFulfillmentSelectionError(null)
        }
      } catch (e) {
        if (options?.throwOnError) throw e
        if (!options?.silent) {
          setFulfillmentSelectionError(
            e instanceof ApiError ? e.message : 'Enregistrement fulfillment impossible.',
          )
        }
      }
    },
    [selectedFulfillmentChannelIntegrationId, token],
  )

  const refreshFulfillmentFcBanner = useCallback(async () => {
    if (!token) {
      setFulfillmentFcBannerCount(null)
      return
    }
    const cid = selectedFulfillmentChannelIntegrationId.trim()
    if (!cid) {
      setFulfillmentFcBannerCount(null)
      return
    }
    try {
      const impact = await getFulfillmentChangeImpact(token, { channelIntegrationId: cid })
      setFulfillmentFcBannerCount(
        impact.fulfillmentCenterInProgress > 0 ? impact.fulfillmentCenterInProgress : null,
      )
    } catch {
      setFulfillmentFcBannerCount(null)
    }
  }, [token, selectedFulfillmentChannelIntegrationId])

  const persistModesFromSet = useCallback(
    async (next: Set<FulfillmentModeId>) => {
      if (!token) return
      setFulfillmentSelectionError(null)
      try {
        await saveFulfillmentSettings(
          Array.from(next),
          selectedFulfillmentCenterId,
          selectedFcConfirmationMode,
          selectedDeliveryCompanyId,
          { silent: true, throwOnError: true },
        )
      } catch (e) {
        setFulfillmentSelectionError(
          e instanceof ApiError ? e.message : 'Enregistrement fulfillment impossible.',
        )
        return
      }
      setSelectedFulfillmentModes(next)
      await refreshFulfillmentFcBanner()
      void (async () => {
        try {
          const rows = await listFulfillmentAppSettingsAll(token)
          setFulfillmentSettingsByStore(rows)
        } catch {
          // best-effort
        }
      })()
    },
    [
      token,
      saveFulfillmentSettings,
      selectedFulfillmentCenterId,
      selectedFcConfirmationMode,
      selectedDeliveryCompanyId,
      refreshFulfillmentFcBanner,
    ],
  )

  const runImpactGateThenPersist = useCallback(
    async (next: Set<FulfillmentModeId>, headlineModeLabel: string, focusModeId?: FulfillmentModeId) => {
      if (!token) return
      const cid = selectedFulfillmentChannelIntegrationId.trim()
      const removed = [...selectedFulfillmentModes].filter(
        (m) => !next.has(m) && m !== 'ERP_FULL_SERVICE',
      )

      if (cid && removed.length > 0) {
        for (const mode of removed) {
          try {
            const impact = await getFulfillmentChangeImpact(token, {
              channelIntegrationId: cid,
              mode: mode as FulfillmentMode,
            })
            if (impact.hasImpact) {
              setFulfillmentSelectionError(
                buildFulfillmentDeactivateBlockMessage(
                  fulfillmentModeDisplayLabels[mode],
                  impact.inProgressOrders,
                  impact.pendingPackOrders,
                ),
              )
              return
            }
          } catch (e) {
            setFulfillmentSelectionError(
              e instanceof ApiError ? e.message : 'Vérification des commandes en cours impossible.',
            )
            return
          }
        }
        setFulfillmentSelectionError(null)
        await persistModesFromSet(next)
        startTransition(() => {
          setActiveConfigMode((prev) => {
            if (focusModeId && next.has(focusModeId)) return focusModeId
            return next.has(prev) ? prev : (Array.from(next)[0] ?? 'FULFILLMENT_CENTER')
          })
        })
        return
      }

      let impact: FulfillmentChangeImpact | null = null
      if (cid) {
        try {
          impact = await getFulfillmentChangeImpact(token, { channelIntegrationId: cid })
        } catch {
          impact = null
        }
      }
      if (impact?.hasImpact) {
        setPendingFulfillmentImpact({
          nextModes: Array.from(next),
          impact,
          headlineModeLabel,
          focusModeId,
        })
        return
      }
      setFulfillmentSelectionError(null)
      await persistModesFromSet(next)
      startTransition(() => {
        setActiveConfigMode((prev) => {
          if (focusModeId && next.has(focusModeId)) return focusModeId
          return next.has(prev) ? prev : (Array.from(next)[0] ?? 'FULFILLMENT_CENTER')
        })
      })
    },
    [token, selectedFulfillmentChannelIntegrationId, persistModesFromSet, selectedFulfillmentModes],
  )

  const loadInternalDeliveryTeamStatus = useCallback(
    async (force = false) => {
      if (!token || !user?.isSuperAdmin) return
      if (!force) {
        const cached = sessionCacheGet<boolean>(
          SETTINGS_INTERNAL_DELIVERY_TEAM_CACHE_NS,
          'assigned',
          2 * 60 * 1000,
        )
        if (cached !== null) {
          setInternalDeliveryTeamAssigned(cached)
          return
        }
      }
      setInternalDeliveryTeamLoading(true)
      try {
        const admins = await listAdmins(token)
        const hasDeliveryTeam = admins.some((admin) =>
          (admin.roles ?? []).some((role) =>
            /livreur|delivery|driver|coursier/i.test(`${role.slug} ${role.name}`),
          ),
        )
        setInternalDeliveryTeamAssigned(hasDeliveryTeam)
        sessionCacheSet(SETTINGS_INTERNAL_DELIVERY_TEAM_CACHE_NS, 'assigned', hasDeliveryTeam)
      } catch {
        setInternalDeliveryTeamAssigned(null)
      } finally {
        setInternalDeliveryTeamLoading(false)
      }
    },
    [token, user?.isSuperAdmin],
  )

  useEffect(() => {
    if (!token) {
      setFulfillmentStoreConfigLoading(false)
      return
    }
    const loadId = ++fulfillmentStoreLoadGenRef.current
    const ac = new AbortController()
    setFulfillmentStoreConfigLoading(true)
    setFulfillmentSelectionError(null)
    void (async () => {
      try {
        const cfg = await getFulfillmentAppSettings(token, {
          channelIntegrationId: selectedFulfillmentChannelIntegrationId || undefined,
          signal: ac.signal,
        })
        if (loadId !== fulfillmentStoreLoadGenRef.current) return
        const nextModes = cfg.fulfillmentActiveModes.slice(
          0,
          FULFILLMENT_SELECTION_LIMIT,
        ) as FulfillmentModeId[]
        setSelectedFulfillmentModes(new Set(nextModes))
        setActiveConfigMode(nextModes[0] ?? 'FULFILLMENT_CENTER')
        setSelectedFulfillmentCenterId(cfg.fulfillmentCenterPartner ?? fulfillmentCenterOptions[0]?.id ?? '')
        setSelectedFcConfirmationMode(cfg.fulfillmentCenterConfirmationMode ?? 'INTERNAL_TEAM')
        setSelectedDeliveryCompanyId(cfg.deliveryCompanyPartner ?? '')
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
        if (loadId !== fulfillmentStoreLoadGenRef.current) return
        setFulfillmentSelectionError(
          e instanceof ApiError ? e.message : 'Chargement fulfillment impossible.',
        )
      } finally {
        if (loadId === fulfillmentStoreLoadGenRef.current) {
          setFulfillmentStoreConfigLoading(false)
        }
      }
    })()
    return () => {
      ac.abort()
    }
  }, [selectedFulfillmentChannelIntegrationId, token])

  useEffect(() => {
    if (
      activeSection !== 'fulfillment' ||
      activeConfigMode !== 'LIVRAISON_INTERNE' ||
      !selectedFulfillmentModes.has('LIVRAISON_INTERNE')
    ) {
      return
    }
    void loadInternalDeliveryTeamStatus()
  }, [
    activeConfigMode,
    activeSection,
    loadInternalDeliveryTeamStatus,
    selectedFulfillmentModes,
  ])

  useEffect(() => {
    if (activeSection !== 'fulfillment' || !token) return
    void refreshFulfillmentFcBanner()
  }, [activeSection, token, refreshFulfillmentFcBanner])

  const activateFulfillmentMode = useCallback(
    async (mode: FulfillmentModeId) => {
      if (mode === 'ERP_FULL_SERVICE') return
      if (mode === 'FULFILLMENT_CENTER' && !selectedFulfillmentCenterId) {
        setFulfillmentSelectionError(
          'Choisissez d’abord un fulfillment center partenaire pour activer FULFILLMENT_CENTER.',
        )
        return
      }
      if (mode === 'FULFILLMENT_CENTER' && !selectedFcConfirmationMode) {
        setFulfillmentSelectionError(
          'Choisissez qui confirme les commandes pour activer FULFILLMENT_CENTER.',
        )
        return
      }
      if (mode === 'LIVRAISON_EXTERNE' && !selectedDeliveryCompanyId) {
        setFulfillmentSelectionError(
          'Choisissez d’abord une societe de livraison pour activer LIVRAISON_EXTERNE.',
        )
        return
      }
      const next = new Set(selectedFulfillmentModes)
      if (next.has(mode)) return
      if (next.size >= FULFILLMENT_SELECTION_LIMIT) {
        setFulfillmentSelectionError(
          'Limite atteinte : désactivez un mode actif avant d’en activer un autre.',
        )
        return
      }
      next.add(mode)
      setFulfillmentModesBusy(true)
      try {
        await runImpactGateThenPersist(next, fulfillmentModeDisplayLabels[mode], mode)
      } finally {
        setFulfillmentModesBusy(false)
      }
    },
    [
      runImpactGateThenPersist,
      selectedDeliveryCompanyId,
      selectedFcConfirmationMode,
      selectedFulfillmentCenterId,
      selectedFulfillmentModes,
    ],
  )

  const fulfillmentInactivePreviewLocked = useMemo(() => {
    if (selectedFulfillmentModes.size < FULFILLMENT_SELECTION_LIMIT) return false
    if (activeConfigMode === 'ERP_FULL_SERVICE') return false
    return !selectedFulfillmentModes.has(activeConfigMode)
  }, [activeConfigMode, selectedFulfillmentModes])

  const deactivateFulfillmentMode = useCallback(
    async (mode: FulfillmentModeId) => {
      const next = new Set(selectedFulfillmentModes)
      if (!next.has(mode)) return
      if (next.size <= 1) {
        setFulfillmentSelectionError('Au moins un modele logistique doit rester actif.')
        return
      }
      setFulfillmentSelectionError(null)
      next.delete(mode)
      setFulfillmentModesBusy(true)
      try {
        await runImpactGateThenPersist(next, fulfillmentModeDisplayLabels[mode])
      } finally {
        setFulfillmentModesBusy(false)
      }
    },
    [runImpactGateThenPersist, selectedFulfillmentModes],
  )

  const navigateToSection = onNavigateSection ?? (() => {})

  return (
    <>
      {pendingFcConfirmationMode ? (
                <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
                  <button
                    type="button"
                    className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
                    aria-label="Fermer la fenêtre"
                    onClick={() => setPendingFcConfirmationMode(null)}
                  />
                  <div
                    role="dialog"
                    aria-modal="true"
                    className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
                  >
                    <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
                      <h3 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                        Confirmer le changement
                      </h3>
                      <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                        Voulez-vous vraiment changer le mode de confirmation des commandes ?
                      </p>
                      <p className="mt-2 text-xs text-[#4B5563] dark:text-muted-foreground">
                        {pendingFcConfirmationMode === 'INTERNAL_TEAM'
                          ? 'Equipe interne: vos agents confirment les commandes, puis la preparation/expedition reste geree via le fulfillment center.'
                          : 'Fulfillment center: chaque commande est envoyee automatiquement au fulfillment center pour confirmation et expedition.'}
                      </p>
                    </div>
                    <div className="flex justify-end gap-2 px-5 py-4">
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-lg"
                        onClick={() => setPendingFcConfirmationMode(null)}
                      >
                        Annuler
                      </Button>
                      <Button
                        type="button"
                        className={cn(academyPrimarySolidButtonClass)}
                        onClick={() => {
                          const nextMode = pendingFcConfirmationMode
                          setSelectedFcConfirmationMode(nextMode)
                          setPendingFcConfirmationMode(null)
                          setFulfillmentSelectionError(null)
                          void saveFulfillmentSettings(
                            Array.from(selectedFulfillmentModes),
                            selectedFulfillmentCenterId,
                            nextMode,
                            selectedDeliveryCompanyId,
                            { silent: true },
                          )
                        }}
                      >
                        Confirmer
                      </Button>
                    </div>
                  </div>
                </div>
      ) : null}
      {pendingFulfillmentCenterId ? (
                <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
                  <button
                    type="button"
                    className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
                    aria-label="Fermer la fenêtre"
                    onClick={() => setPendingFulfillmentCenterId(null)}
                  />
                  <div
                    role="dialog"
                    aria-modal="true"
                    className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
                  >
                    <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
                      <h3 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                        Confirmer le changement
                      </h3>
                      <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                        Voulez-vous vraiment changer le fulfillment center actif ?
                      </p>
                      <p className="mt-2 text-xs text-[#4B5563] dark:text-muted-foreground">
                        Nouveau centre: {fulfillmentCenterOptions.find((c) => c.id === pendingFulfillmentCenterId)?.name}
                      </p>
                    </div>
                    <div className="flex justify-end gap-2 px-5 py-4">
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-lg"
                        onClick={() => setPendingFulfillmentCenterId(null)}
                      >
                        Annuler
                      </Button>
                      <Button
                        type="button"
                        className={cn(academyPrimarySolidButtonClass)}
                        onClick={() => {
                          const nextCenter = pendingFulfillmentCenterId
                          setSelectedFulfillmentCenterId(nextCenter)
                          setPendingFulfillmentCenterId(null)
                          setFulfillmentSelectionError(null)
                          void saveFulfillmentSettings(
                            Array.from(selectedFulfillmentModes),
                            nextCenter,
                            selectedFcConfirmationMode,
                            selectedDeliveryCompanyId,
                            { silent: true },
                          )
                        }}
                      >
                        Confirmer
                      </Button>
                    </div>
                  </div>
                </div>
      ) : null}
      {pendingDeliveryCompanyId ? (
                <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
                  <button
                    type="button"
                    className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
                    aria-label="Fermer la fenêtre"
                    onClick={() => setPendingDeliveryCompanyId(null)}
                  />
                  <div
                    role="dialog"
                    aria-modal="true"
                    className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
                  >
                    <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
                      <h3 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                        Confirmer le changement
                      </h3>
                      <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                        Voulez-vous vraiment changer la societe de livraison ?
                      </p>
                      <p className="mt-2 text-xs text-[#4B5563] dark:text-muted-foreground">
                        Nouveau partenaire:{' '}
                        {deliveryCompanyOptions.find((c) => c.id === pendingDeliveryCompanyId)?.name}
                      </p>
                    </div>
                    <div className="flex justify-end gap-2 px-5 py-4">
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-lg"
                        onClick={() => setPendingDeliveryCompanyId(null)}
                      >
                        Annuler
                      </Button>
                      <Button
                        type="button"
                        className={cn(academyPrimarySolidButtonClass)}
                        onClick={() => {
                          const nextCompany = pendingDeliveryCompanyId
                          setSelectedDeliveryCompanyId(nextCompany)
                          setPendingDeliveryCompanyId(null)
                          setFulfillmentSelectionError(null)
                          void saveFulfillmentSettings(
                            Array.from(selectedFulfillmentModes),
                            selectedFulfillmentCenterId,
                            selectedFcConfirmationMode,
                            nextCompany,
                            { silent: true },
                          )
                        }}
                      >
                        Confirmer
                      </Button>
                    </div>
                  </div>
                </div>
      ) : null}
      {pendingFulfillmentImpact ? (
                <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
                  <button
                    type="button"
                    className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
                    aria-label="Fermer la fenêtre"
                    onClick={() => setPendingFulfillmentImpact(null)}
                  />
                  <div
                    role="dialog"
                    aria-modal="true"
                    className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
                  >
                    <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
                      <h3 className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                        <span aria-hidden>⚠️ </span>
                        Changement de configuration
                      </h3>
                      <p className="mt-3 text-sm text-[#1F2937] dark:text-foreground">
                        Vous avez{' '}
                        <strong>{pendingFulfillmentImpact.impact.inProgressOrders}</strong> commande(s) en cours sous «{' '}
                        {pendingFulfillmentImpact.headlineModeLabel} ».
                        {pendingFulfillmentImpact.impact.pendingPackOrders > 0 ? (
                          <>
                            {' '}
                            Dont <strong>{pendingFulfillmentImpact.impact.pendingPackOrders}</strong> flux pick-pack encore
                            actif(s).
                          </>
                        ) : null}
                      </p>
                      <p className="mt-3 text-sm text-[#4B5563] dark:text-muted-foreground">
                        Ces commandes continueront sous leur configuration actuelle jusqu&apos;à livraison. Seules les
                        nouvelles commandes utiliseront la nouvelle configuration.
                      </p>
                    </div>
                    <div className="flex justify-end gap-2 px-5 py-4">
                      <Button
                        type="button"
                        variant="outline"
                        className="rounded-lg"
                        onClick={() => setPendingFulfillmentImpact(null)}
                      >
                        Annuler
                      </Button>
                      <Button
                        type="button"
                        className={cn(academyPrimarySolidButtonClass)}
                        disabled={fulfillmentModesBusy}
                        onClick={() => {
                          const payload = pendingFulfillmentImpact
                          setPendingFulfillmentImpact(null)
                          if (!payload) return
                          setFulfillmentModesBusy(true)
                          void persistModesFromSet(new Set(payload.nextModes)).finally(() => {
                            setFulfillmentModesBusy(false)
                            startTransition(() => {
                              const n = new Set(payload.nextModes)
                              setActiveConfigMode((prev) => {
                                if (payload.focusModeId && n.has(payload.focusModeId)) return payload.focusModeId
                                return n.has(prev) ? prev : (Array.from(n)[0] ?? 'FULFILLMENT_CENTER')
                              })
                            })
                          })
                        }}
                      >
                        Confirmer le changement
                      </Button>
                    </div>
                  </div>
                </div>
      ) : null}

      {activeSection === 'fulfillment' ? (
        <article className={cn(academyCard)}>
                    <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
                      <p className="min-w-0 text-sm leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                        Configuration du modèle logistique par tenant et par flux commande.
                      </p>
                    </header>
                    <div className="space-y-5 px-5 py-5">
                      {fulfillmentFcBannerCount != null && fulfillmentFcBannerCount > 0 ? (
                        <div className="flex flex-col gap-2 rounded-xl border border-sky-200/80 bg-sky-50/90 px-4 py-3 text-sm text-sky-950 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-100">
                          <p>
                            <span aria-hidden>ℹ️ </span>
                            {fulfillmentFcBannerCount} commande{fulfillmentFcBannerCount > 1 ? 's sont' : ' est'} encore en
                            cours sous Fulfillment Center. Elles seront traitées normalement jusqu&apos;à leur livraison.
                          </p>
                          <Link
                            to="/sales?fulfillment_type=FULFILLMENT_CENTER"
                            className="inline-flex w-fit items-center gap-1 text-sm font-semibold text-[#1F2937] underline-offset-2 hover:underline dark:text-primary"
                          >
                            Voir ces commandes →
                          </Link>
                        </div>
                      ) : null}
                      {channelIntegrations.length === 0 ? (
                        <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-4 dark:border-border dark:bg-muted/20">
                          <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E] dark:border-[#78350F] dark:bg-[#78350F]/20 dark:text-[#FCD34D]">
                            <p>
                              Aucune boutique connectée.{' '}
                              <Link to={INTEGRATIONS_SHOPIFY_PATH} className="font-medium underline">
                                Connectez une boutique Shopify
                              </Link>{' '}
                              d&apos;abord.
                            </p>
                            <Button
                              type="button"
                              variant="outline"
                              className="mt-3 rounded-lg"
                              onClick={() => navigateToSection('integrations')}
                            >
                              Aller à Boutique
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                      <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-sm dark:border-border dark:bg-card dark:shadow-none">
                        <label
                          htmlFor="fulfillment-store-picker"
                          className="block border-b border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs font-semibold text-[#1F2937] dark:border-border dark:bg-muted/25 dark:text-foreground"
                        >
                          Configurer pour
                        </label>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              id="fulfillment-store-picker"
                              type="button"
                              className={cn(
                                'flex w-full min-w-0 items-center gap-2.5 px-3 py-2.5 text-left text-sm font-medium text-[#1F2937] transition-colors',
                                'min-h-[48px] rounded-none border-0 bg-white hover:bg-[#FAFAFA]',
                                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1F2937]/18 dark:bg-card dark:text-foreground dark:hover:bg-muted/20 dark:focus-visible:ring-primary/25',
                                'disabled:cursor-not-allowed disabled:opacity-60',
                              )}
                              disabled={channelIntegrations.length === 0 || fulfillmentStoreConfigLoading}
                            >
                              <span className="flex min-w-0 flex-1 items-center gap-2.5">
                                <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-[#E5E7EB] bg-[#F3F4F6] text-[#1F2937] dark:border-border dark:bg-muted/40 dark:text-foreground">
                                  <Store className="size-3.5" aria-hidden />
                                </span>
                                <span className="min-w-0 flex-1 leading-tight">
                                  <span className="block truncate">
                                    {channelIntegrations.find((i) => i.id === selectedFulfillmentChannelIntegrationId)?.name ||
                                      'Aucune boutique connectée'}
                                  </span>
                                  <span className="mt-0.5 block truncate font-mono text-[11px] font-normal text-[#6B7280] dark:text-muted-foreground">
                                    {channelIntegrations.find((i) => i.id === selectedFulfillmentChannelIntegrationId)?.shopDomain ||
                                      'Connectez une boutique pour configurer'}
                                  </span>
                                </span>
                              </span>
                              <ChevronDown className="size-4 shrink-0 text-[#6B7280] dark:text-muted-foreground" aria-hidden />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="start"
                            className="w-[var(--radix-dropdown-menu-trigger-width)] rounded-xl border border-slate-200/80 bg-white/95 p-1.5 shadow-xl backdrop-blur-sm dark:border-border dark:bg-card/95"
                          >
                            {channelIntegrations.map((integration) => {
                              const active = integration.id === selectedFulfillmentChannelIntegrationId
                              return (
                                <DropdownMenuItem
                                  key={integration.id}
                                  className="mb-0.5 rounded-lg border border-transparent px-2 py-2 last:mb-0 focus:border-[#1F2937]/15 focus:bg-[#1F2937]/10"
                                  onSelect={() => setSelectedFulfillmentChannelIntegrationId(integration.id)}
                                >
                                  <Store className="size-4 text-[#1F2937] dark:text-primary" aria-hidden />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-medium">{integration.name}</span>
                                    {integration.shopDomain ? (
                                      <span className="block truncate font-mono text-[11px] text-muted-foreground">
                                        {integration.shopDomain}
                                      </span>
                                    ) : null}
                                  </span>
                                  {active ? <Check className="size-4 text-[#1F2937] dark:text-primary" aria-hidden /> : null}
                                </DropdownMenuItem>
                              )
                            })}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      {fulfillmentStoreConfigLoading ? (
                        <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
                          <div className="rounded-xl border border-[#E5E7EB] bg-gradient-to-b from-[#FAFAFA] to-white p-4 dark:border-border dark:from-muted/20 dark:to-card">
                            <SkeletonText lines={2} className="max-w-lg" />
                            <div className="mt-3 flex justify-end">
                              <Skeleton className="h-6 w-28 rounded-full" />
                            </div>
                          </div>
                          <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
                            {[0, 1, 2, 3].map((i) => (
                              <Skeleton key={i} className="min-h-[148px] rounded-xl" />
                            ))}
                          </div>
                          <SkeletonCard className="border-[#E5E7EB] bg-[#FAFAFA]/40 dark:border-border dark:bg-muted/10" />
                        </div>
                      ) : (
                        <div className="relative flex min-h-[120px] flex-col gap-6">
                      <div className="rounded-xl border border-[#E5E7EB] bg-gradient-to-b from-[#FAFAFA] to-white p-4 dark:border-border dark:from-muted/20 dark:to-card">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">
                              Modeles logistiques actifs
                            </p>
                            <p className="mt-1 text-xs text-[#6B7280] dark:text-muted-foreground">
                              Choisissez comment ce tenant opere la logistique. Vous pouvez activer jusqu&apos;a{' '}
                              <strong>{FULFILLMENT_SELECTION_LIMIT} systemes</strong> en parallele.
                            </p>
                          </div>
                          <Badge
                            className={cn(
                              'h-6 border-0 px-2.5 text-[11px] font-semibold',
                              selectedFulfillmentModes.size >= FULFILLMENT_SELECTION_LIMIT
                                ? 'bg-[#1F2937]/12 text-[#1F2937] dark:bg-primary/20 dark:text-foreground'
                                : 'bg-[#EEF2FF] text-[#4338CA] dark:bg-primary/15 dark:text-foreground',
                            )}
                          >
                            {selectedFulfillmentModes.size}/{FULFILLMENT_SELECTION_LIMIT} selectionnes
                          </Badge>
                        </div>
                      </div>
                      <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        {fulfillmentModeCards.map((mode) => {
                          const isSelected = selectedFulfillmentModes.has(mode.id)
                          const isConfigActive = activeConfigMode === mode.id
                          const isEditing = isSelected && isConfigActive
                          const isActiveElsewhere = isSelected && !isConfigActive
                          const isConfiguringOff = !isSelected && isConfigActive
                          const externeCompanyLabel =
                            mode.id === 'LIVRAISON_EXTERNE' && selectedDeliveryCompanyId
                              ? deliveryCompanyDisplayName(selectedDeliveryCompanyId)
                              : null
                          const cardTitle =
                            externeCompanyLabel && externeCompanyLabel !== 'Transporteur externe'
                              ? externeCompanyLabel
                              : mode.title
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              aria-pressed={isSelected}
                              aria-current={isConfigActive ? 'step' : undefined}
                              onClick={() => {
                                startTransition(() => {
                                  setActiveConfigMode(mode.id)
                                })
                              }}
                              disabled={Boolean(mode.disabled) || fulfillmentStoreConfigLoading || fulfillmentModesBusy}
                              className={cn(
                                'relative flex h-full min-h-[148px] flex-col overflow-hidden rounded-xl border-2 bg-white p-4 pt-5 text-left shadow-sm transition-all duration-200 dark:bg-card',
                                Boolean(mode.disabled) && 'cursor-not-allowed opacity-60',
                                isEditing &&
                                  'border-emerald-500 bg-gradient-to-b from-emerald-50/95 to-white shadow-[0_10px_36px_-12px_rgba(16,185,129,0.45)] ring-0 dark:border-emerald-500/70 dark:from-emerald-950/50 dark:to-card dark:shadow-[0_12px_40px_-14px_rgba(16,185,129,0.35)]',
                                isActiveElsewhere &&
                                  'border-emerald-400/85 bg-emerald-50/35 shadow-[0_2px_12px_-4px_rgba(16,185,129,0.2)] hover:border-emerald-500 dark:border-emerald-600/45 dark:bg-emerald-950/25 dark:hover:border-emerald-500/80',
                                isConfiguringOff &&
                                  'border-sky-400 bg-gradient-to-b from-sky-50/90 to-white shadow-[0_8px_28px_-10px_rgba(14,165,233,0.35)] dark:border-sky-500/55 dark:from-sky-950/40 dark:to-card dark:shadow-[0_10px_32px_-12px_rgba(14,165,233,0.25)]',
                                !isSelected && !isConfigActive &&
                                  'border-[#E5E7EB] hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md dark:border-border dark:hover:border-muted-foreground/30',
                              )}
                            >
                              <span
                                className={cn(
                                  'pointer-events-none absolute inset-x-0 top-0 h-1.5 rounded-t-[10px]',
                                  isEditing &&
                                    'bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-500 dark:from-emerald-400 dark:via-emerald-500 dark:to-teal-400',
                                  isConfiguringOff &&
                                    'bg-gradient-to-r from-sky-500 via-sky-400 to-cyan-500 dark:from-sky-400 dark:to-cyan-500',
                                  !isConfigActive && 'hidden',
                                )}
                                aria-hidden
                              />
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 flex-1 items-center gap-2">
                                  {mode.icon}
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-[#1F2937] dark:text-foreground">
                                      {cardTitle}
                                    </p>
                                    {externeCompanyLabel && cardTitle !== mode.title ? (
                                      <p className="truncate text-[10px] font-medium text-muted-foreground">
                                        {mode.title}
                                      </p>
                                    ) : null}
                                  </div>
                                </div>
                                <span
                                  className={cn(
                                    'inline-flex min-h-6 min-w-[3.25rem] shrink-0 items-center justify-center rounded-full border px-2 text-[10px] font-semibold uppercase tracking-wide',
                                    mode.disabled
                                      ? 'border-[#E5E7EB] bg-[#F3F4F6] text-[#9CA3AF] dark:border-border dark:bg-muted/20 dark:text-muted-foreground'
                                      : isEditing
                                        ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm dark:border-emerald-400 dark:bg-emerald-500 dark:text-emerald-950'
                                        : isActiveElsewhere
                                          ? 'border-emerald-500/70 bg-emerald-100 text-emerald-900 dark:border-emerald-500/50 dark:bg-emerald-950/50 dark:text-emerald-100'
                                          : isConfiguringOff
                                            ? 'border-sky-500/70 bg-sky-100 text-sky-900 dark:border-sky-400/60 dark:bg-sky-950/45 dark:text-sky-100'
                                            : 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#7F1D1D]/30 dark:text-[#FCA5A5]',
                                  )}
                                >
                                  {mode.disabled
                                    ? 'Bientot'
                                    : isEditing
                                      ? 'Actif'
                                      : isActiveElsewhere
                                        ? 'Actif'
                                        : isConfiguringOff
                                          ? 'Edition'
                                          : 'Off'}
                                </span>
                              </div>
                              <p className="mt-2 line-clamp-3 text-xs text-[#6B7280] dark:text-muted-foreground">{mode.description}</p>
                              {isEditing ? (
                                <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-300">
                                  Configuration affichee ci-dessous
                                </p>
                              ) : isActiveElsewhere ? (
                                <p className="mt-2 text-[10px] font-medium text-emerald-800/90 dark:text-emerald-200/90">
                                  Mode actif — ouvrez pour regler les options
                                </p>
                              ) : isConfiguringOff ? (
                                <p className="mt-2 text-[10px] font-medium text-sky-800 dark:text-sky-200/90">
                                  Apercu des reglages — activez le mode pour l&apos;appliquer
                                </p>
                              ) : null}
                              {mode.id === 'FULFILLMENT_CENTER' && selectedFcConfirmationMode ? (
                                <p className="mt-1 text-[11px] font-medium text-[#6B7280] dark:text-muted-foreground">
                                  Confirmation: {selectedFcConfirmationMode === 'INTERNAL_TEAM' ? 'Equipe interne' : 'Fulfillment center'}
                                </p>
                              ) : null}
                            </button>
                          )
                        })}
                      </div>
                      <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-4 dark:border-border dark:bg-muted/20">
                        <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3 dark:border-border">
                          <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">
                            Configuration du mode
                          </p>
                          <Badge variant="secondary" className="text-[10px]">
                            {fulfillmentModeDisplayLabels[activeConfigMode]}
                          </Badge>
                        </div>
                        {fulfillmentInactivePreviewLocked ? (
                          <div
                            className="mt-3 rounded-lg border border-amber-200/90 bg-amber-50/95 px-3 py-2.5 text-xs text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-100"
                            role="status"
                          >
                            <p className="font-semibold text-amber-950 dark:text-amber-50">
                              Limite de {FULFILLMENT_SELECTION_LIMIT} modeles actifs atteinte
                            </p>
                            <p className="mt-1.5 leading-relaxed text-amber-900/95 dark:text-amber-100/90">
                              Ce mode n&apos;est pas activé. Les choix ci-dessous sont indisponibles tant que vous n&apos;avez
                              pas libéré une place en desactivant un mode depuis les cartes ci-dessus. Pour modifier un mode
                              deja actif, selectionnez sa carte puis ajustez les options ici.
                            </p>
                          </div>
                        ) : null}
                        {activeConfigMode === 'FULFILLMENT_CENTER' ? (
                          <div className="mt-3 space-y-2">
                            <label className="text-xs font-medium text-[#1F2937] dark:text-foreground">
                              Fulfillment center partenaire (requis)
                            </label>
                            <div className="grid gap-2 sm:grid-cols-3">
                              {fulfillmentCenterOptions.map((center) => {
                                const active = selectedFulfillmentCenterId === center.id
                                return (
                                  <button
                                    key={center.id}
                                    type="button"
                                    aria-pressed={active}
                                    disabled={fulfillmentInactivePreviewLocked || fulfillmentModesBusy}
                                    onClick={() => {
                                      if (center.id === selectedFulfillmentCenterId) return
                                      setPendingFulfillmentCenterId(center.id)
                                    }}
                                    className={cn(
                                      'rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-all duration-200',
                                      active
                                        ? 'border-[#86EFAC] bg-[#ECFDF5] text-[#166534] shadow-[0_2px_8px_rgba(34,197,94,0.14)] dark:border-[#166534] dark:bg-[#14532D]/25 dark:text-[#86EFAC]'
                                        : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#1F2937]/25 hover:bg-[#F9FAFB] dark:border-border dark:bg-background dark:text-muted-foreground dark:hover:bg-muted/30',
                                      (fulfillmentInactivePreviewLocked || fulfillmentModesBusy) &&
                                        'cursor-not-allowed opacity-50 hover:border-[#E5E7EB] hover:bg-white dark:hover:border-border dark:hover:bg-background',
                                    )}
                                  >
                                    {center.name}
                                  </button>
                                )
                              })}
                            </div>
                            <div className="pt-1 space-y-2">
                              <label className="text-xs font-medium text-[#1F2937] dark:text-foreground">
                                Confirmation des commandes
                              </label>
                              <div className="rounded-xl border border-[#E5E7EB] bg-white p-2 shadow-[0_1px_2px_rgba(31,41,55,0.06)] dark:border-border dark:bg-background dark:shadow-none">
                                <div className="grid gap-2 sm:grid-cols-2">
                                  {fcConfirmationHandlingOptions.map((item) => {
                                    const active = selectedFcConfirmationMode === item.id
                                    return (
                                      <button
                                        key={item.id}
                                        type="button"
                                        disabled={fulfillmentInactivePreviewLocked || fulfillmentModesBusy}
                                        onClick={() => {
                                          if (item.id === selectedFcConfirmationMode) return
                                          setPendingFcConfirmationMode(item.id)
                                        }}
                                        className={cn(
                                          'rounded-xl border px-3 py-2.5 text-left transition-all duration-200',
                                          active
                                            ? 'border-[#86EFAC] bg-[#ECFDF5] text-[#065F46] shadow-[0_2px_8px_rgba(34,197,94,0.16)] dark:border-[#166534] dark:bg-[#14532D]/20 dark:text-[#86EFAC]'
                                            : 'border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563] hover:border-[#D1D5DB] dark:border-border dark:bg-muted/20 dark:text-muted-foreground',
                                          (fulfillmentInactivePreviewLocked || fulfillmentModesBusy) &&
                                            'cursor-not-allowed opacity-50 hover:border-[#E5E7EB] dark:hover:border-border',
                                        )}
                                        aria-pressed={active}
                                      >
                                        <div className="flex items-center gap-3">
                                          <span
                                            className={cn(
                                              'relative inline-flex h-7 w-14 shrink-0 items-center rounded-full border transition-all duration-200',
                                              active
                                                ? 'border-[var(--brand-orange)] bg-[var(--brand-orange)]'
                                                : 'border-[#D1D5DB] bg-[#D1D5DB] dark:border-[#4B5563] dark:bg-[#4B5563]',
                                            )}
                                          >
                                            <span
                                              className={cn(
                                                'absolute top-1/2 size-6 -translate-y-1/2 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.25)] transition-transform duration-200',
                                                active ? 'translate-x-7' : 'translate-x-0.5',
                                              )}
                                            />
                                            <span
                                              className={cn(
                                                'w-full px-2 text-[10px] font-bold uppercase tracking-wide',
                                                active ? 'text-white' : 'text-white/85',
                                              )}
                                            >
                                              {active ? 'ON' : 'OFF'}
                                            </span>
                                          </span>
                                          <span className="min-w-0 text-xs font-semibold leading-tight">
                                            {item.name}
                                          </span>
                                        </div>
                                      </button>
                                    )
                                  })}
                                </div>
                              </div>
                            </div>
                            <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                              Ce mode externalise la preparation et le stock.
                            </p>
                            <div className="flex flex-wrap justify-end gap-2 pt-2">
                              {selectedFulfillmentModes.has('FULFILLMENT_CENTER') ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="rounded-lg"
                                  disabled={fulfillmentModesBusy}
                                  onClick={() => void deactivateFulfillmentMode('FULFILLMENT_CENTER')}
                                >
                                  Desactiver ce mode
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  className={cn(academyPrimarySolidButtonClass)}
                                  disabled={fulfillmentModesBusy || fulfillmentInactivePreviewLocked}
                                  title={
                                    fulfillmentInactivePreviewLocked
                                      ? 'Desactivez un mode actif pour en activer un autre.'
                                      : undefined
                                  }
                                  onClick={() => void activateFulfillmentMode('FULFILLMENT_CENTER')}
                                >
                                  Activer ce mode
                                </Button>
                              )}
                            </div>
                          </div>
                        ) : null}
                        {activeConfigMode === 'LIVRAISON_EXTERNE' ? (
                          <div className="mt-3 space-y-2">
                            <div className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#4B5563] dark:border-border dark:bg-background dark:text-muted-foreground">
                              <span className="font-semibold text-[#1F2937] dark:text-foreground">Source stock ERP.</span>{' '}
                              Vos quantités sont gérées dans Inventaire : création d&apos;articles, ajustements et corrections. Shopify sert au catalogue/import initial,
                              pas comme référence continue des niveaux.
                            </div>
                            <label className="text-xs font-medium text-[#1F2937] dark:text-foreground">
                              Societe de livraison (requis)
                            </label>
                            <div className="grid gap-2 sm:grid-cols-3">
                              {deliveryCompanyOptions.map((company) => {
                                const active = selectedDeliveryCompanyId === company.id
                                return (
                                  <button
                                    key={company.id}
                                    type="button"
                                    aria-pressed={active}
                                    disabled={fulfillmentInactivePreviewLocked || fulfillmentModesBusy}
                                    onClick={() => {
                                      if (company.id === selectedDeliveryCompanyId) return
                                      setPendingDeliveryCompanyId(company.id)
                                    }}
                                    className={cn(
                                      'rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-all duration-200',
                                      active
                                        ? 'border-[#86EFAC] bg-[#ECFDF5] text-[#166534] shadow-[0_2px_8px_rgba(34,197,94,0.14)] dark:border-[#166534] dark:bg-[#14532D]/25 dark:text-[#86EFAC]'
                                        : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#1F2937]/25 hover:bg-[#F9FAFB] dark:border-border dark:bg-background dark:text-muted-foreground dark:hover:bg-muted/30',
                                      (fulfillmentInactivePreviewLocked || fulfillmentModesBusy) &&
                                        'cursor-not-allowed opacity-50 hover:border-[#E5E7EB] hover:bg-white dark:hover:border-border dark:hover:bg-background',
                                    )}
                                  >
                                    {company.name}
                                  </button>
                                )
                              })}
                            </div>
                            <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                              Le stock reste chez vous, la livraison est confiee au partenaire.
                            </p>
                            <div className="flex flex-wrap justify-end gap-2 pt-2">
                              {selectedFulfillmentModes.has('LIVRAISON_EXTERNE') ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="rounded-lg"
                                  disabled={fulfillmentModesBusy}
                                  onClick={() => void deactivateFulfillmentMode('LIVRAISON_EXTERNE')}
                                >
                                  Desactiver ce mode
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  className={cn(academyPrimarySolidButtonClass)}
                                  disabled={fulfillmentModesBusy || fulfillmentInactivePreviewLocked}
                                  title={
                                    fulfillmentInactivePreviewLocked
                                      ? 'Desactivez un mode actif pour en activer un autre.'
                                      : undefined
                                  }
                                  onClick={() => void activateFulfillmentMode('LIVRAISON_EXTERNE')}
                                >
                                  Activer ce mode
                                </Button>
                              )}
                            </div>
                          </div>
                        ) : null}
                        {activeConfigMode === 'LIVRAISON_INTERNE' ? (
                          <div className="mt-3 space-y-2">
                            {internalDeliveryTeamLoading ? (
                              <div className="rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 text-xs text-[#4B5563] dark:border-border dark:bg-muted/20 dark:text-muted-foreground">
                                Verification de vos livreurs en cours...
                              </div>
                            ) : internalDeliveryTeamAssigned === false ? (
                              <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E] dark:border-[#78350F] dark:bg-[#78350F]/20 dark:text-[#FCD34D]">
                                Aucun livreur n&apos;est assigne pour le moment. Ajoutez des livreurs a votre equipe pour
                                demarrer LIVRAISON_INTERNE.
                              </div>
                            ) : (
                              <div className="rounded-lg border border-[#D1FAE5] bg-[#ECFDF5] px-3 py-2 text-xs text-[#065F46] dark:border-[#065F46] dark:bg-[#064E3B]/20 dark:text-[#6EE7B7]">
                                Vos livreurs sont assignes. Vos equipes gerent preparation et livraison.
                              </div>
                            )}
                            <div className="flex flex-wrap justify-end gap-2 pt-2">
                              {selectedFulfillmentModes.has('LIVRAISON_INTERNE') ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="rounded-lg"
                                  disabled={fulfillmentModesBusy}
                                  onClick={() => void deactivateFulfillmentMode('LIVRAISON_INTERNE')}
                                >
                                  Desactiver ce mode
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  className={cn(academyPrimarySolidButtonClass)}
                                  disabled={fulfillmentModesBusy || fulfillmentInactivePreviewLocked}
                                  title={
                                    fulfillmentInactivePreviewLocked
                                      ? 'Desactivez un mode actif pour en activer un autre.'
                                      : undefined
                                  }
                                  onClick={() => void activateFulfillmentMode('LIVRAISON_INTERNE')}
                                >
                                  Activer ce mode
                                </Button>
                              )}
                            </div>
                          </div>
                        ) : null}
                        {activeConfigMode === 'ERP_FULL_SERVICE' ? (
                          <div className="mt-3 rounded-lg border border-dashed border-[#E5E7EB] bg-white px-3 py-2 text-xs text-[#6B7280] dark:border-border dark:bg-background dark:text-muted-foreground">
                            Ce mode sera active prochainement avec un onboarding dedie.
                          </div>
                        ) : null}
                      </div>
                          {fulfillmentModesBusy ? (
                            <div className="absolute inset-0 z-[2] flex flex-col items-center justify-center gap-2 rounded-xl bg-white/80 backdrop-blur-[1px] dark:bg-background/80">
                              <Loader2 className="size-9 animate-spin text-[#1F2937] dark:text-primary" aria-hidden />
                              <span className="sr-only">Enregistrement fulfillment en cours</span>
                            </div>
                          ) : null}
                        </div>
                      )}
                      {fulfillmentSelectionError ? (
                        <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#7F1D1D]/20 dark:text-[#FCA5A5]">
                          {fulfillmentSelectionError}
                        </div>
                      ) : null}
                      {token &&
                      selectedFulfillmentChannelIntegrationId.trim() &&
                      activeConfigMode !== 'LIVRAISON_INTERNE' ? (
                        <FulfillmentCostSettingsBlock
                          token={token}
                          channelIntegrationId={selectedFulfillmentChannelIntegrationId.trim()}
                          activeModes={selectedFulfillmentModes}
                          fulfillmentCenterConfirmationMode={selectedFcConfirmationMode || null}
                        />
                      ) : null}
                        </>
                      )}
                    </div>
                  </article>
      ) : null}

      {activeSection === 'hr_remuneration' ? (
        <article className={cn(academyCard)}>
                      <header className={cn('border-b border-[#E5E7EB] px-5 py-4 dark:border-border')}>
                        <p className="min-w-0 text-sm leading-snug text-[#6B7280] dark:text-muted-foreground">
                          Rémunération par poste : type de paiement par défaut et règles « à la tâche » (événements, montants,
                          activation).
                        </p>
                      </header>
                      <div className="px-5 py-5">
                        {user?.isSuperAdmin && token ? (
                          <HrRemunerationSettingsBlock token={token} />
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            Cette section est réservée aux super administrateurs (création et modification des règles de
                            paiement).
                          </p>
                        )}
                      </div>
                    </article>
      ) : null}
    </>
  )
}
