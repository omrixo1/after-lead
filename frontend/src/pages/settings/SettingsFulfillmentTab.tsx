import {
  Check,
  ChevronDown,
  MoreHorizontal,
  Package,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  UserRound,
  Warehouse,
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
import { AfterLeadLoadingMark } from '@/components/shared/after-lead-loading'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
import { deliveryCompanyOptions, resolveDeliveryCompanyPartnerId } from '@/lib/fulfillment-partner-labels'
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
  resolveFulfillmentCenterPartnerId,
  fulfillmentModeDisplayLabels,
  SETTINGS_FULFILLMENT_CHANNEL_PREFILL_KEY,
  SETTINGS_INTERNAL_DELIVERY_TEAM_CACHE_NS,
  type FulfillmentModeId,
  type SettingsSection,
} from './settings-types'
import { SettingsSectionLoader } from './settings-shared'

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
  const selectedFulfillmentIntegration = useMemo(
    () => channelIntegrations.find((i) => i.id === selectedFulfillmentChannelIntegrationId),
    [channelIntegrations, selectedFulfillmentChannelIntegrationId],
  )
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
        setSelectedFulfillmentCenterId(resolveFulfillmentCenterPartnerId(cfg.fulfillmentCenterPartner))
        setSelectedFcConfirmationMode(cfg.fulfillmentCenterConfirmationMode ?? 'INTERNAL_TEAM')
        setSelectedDeliveryCompanyId(resolveDeliveryCompanyPartnerId(cfg.deliveryCompanyPartner))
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
                        Voulez-vous vraiment changer qui confirme les commandes COD ?
                      </p>
                      <p className="mt-2 text-xs text-[#4B5563] dark:text-muted-foreground">
                        {pendingFcConfirmationMode === 'INTERNAL_TEAM'
                          ? 'Votre équipe passe les appels de confirmation COD, puis transmet les commandes confirmées au fulfillment center.'
                          : 'Le fulfillment center passe les appels de confirmation COD pour vos commandes.'}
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
                      <div className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border/70 bg-muted/10 px-2 py-1 dark:bg-muted/15">
                        <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                          Configurer pour
                        </span>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              id="fulfillment-store-picker"
                              type="button"
                              className={cn(
                                'inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-md px-2 text-left text-sm font-medium text-foreground transition-colors',
                                'hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                                'disabled:cursor-not-allowed disabled:opacity-60',
                              )}
                              disabled={channelIntegrations.length === 0 || fulfillmentStoreConfigLoading}
                            >
                              <Store className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                              <span className="min-w-0 truncate">
                                {selectedFulfillmentIntegration?.name || 'Aucune boutique'}
                              </span>
                              {selectedFulfillmentIntegration?.shopDomain ? (
                                <span className="hidden truncate font-mono text-[10px] font-normal text-muted-foreground sm:inline">
                                  · {selectedFulfillmentIntegration.shopDomain}
                                </span>
                              ) : null}
                              <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="start"
                            className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-[14rem] rounded-lg border border-slate-200/80 bg-white/95 p-1 shadow-lg backdrop-blur-sm dark:border-border dark:bg-card/95"
                          >
                            {channelIntegrations.map((integration) => {
                              const active = integration.id === selectedFulfillmentChannelIntegrationId
                              return (
                                <DropdownMenuItem
                                  key={integration.id}
                                  className="rounded-md px-2 py-1.5"
                                  onSelect={() => setSelectedFulfillmentChannelIntegrationId(integration.id)}
                                >
                                  <Store className="size-3.5 text-muted-foreground" aria-hidden />
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-medium">{integration.name}</span>
                                    {integration.shopDomain ? (
                                      <span className="block truncate font-mono text-[10px] text-muted-foreground">
                                        {integration.shopDomain}
                                      </span>
                                    ) : null}
                                  </span>
                                  {active ? <Check className="size-3.5 text-primary" aria-hidden /> : null}
                                </DropdownMenuItem>
                              )
                            })}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      {fulfillmentStoreConfigLoading ? (
                        <SettingsSectionLoader className="min-h-[min(48vh,360px)]" />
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
                          const modeCardClass = cn(
                            'relative flex h-full min-h-[148px] flex-col overflow-hidden rounded-xl border-2 bg-white shadow-sm transition-all duration-200 dark:bg-card',
                            Boolean(mode.disabled) && 'opacity-60',
                            isEditing &&
                              'border-emerald-500 bg-gradient-to-b from-emerald-50/95 to-white shadow-[0_10px_36px_-12px_rgba(16,185,129,0.45)] ring-0 dark:border-emerald-500/70 dark:from-emerald-950/50 dark:to-card dark:shadow-[0_12px_40px_-14px_rgba(16,185,129,0.35)]',
                            isActiveElsewhere &&
                              'border-emerald-400/85 bg-emerald-50/35 shadow-[0_2px_12px_-4px_rgba(16,185,129,0.2)] hover:border-emerald-500 dark:border-emerald-600/45 dark:bg-emerald-950/25 dark:hover:border-emerald-500/80',
                            isConfiguringOff &&
                              'border-sky-400 bg-gradient-to-b from-sky-50/90 to-white shadow-[0_8px_28px_-10px_rgba(14,165,233,0.35)] dark:border-sky-500/55 dark:from-sky-950/40 dark:to-card dark:shadow-[0_10px_32px_-12px_rgba(14,165,233,0.25)]',
                            !isSelected &&
                              !isConfigActive &&
                              'border-[#E5E7EB] hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md dark:border-border dark:hover:border-muted-foreground/30',
                          )
                          return (
                            <div key={mode.id} className={modeCardClass}>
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
                              {!mode.disabled ? (
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="absolute right-2 top-2 z-10 h-7 w-7 shrink-0 text-muted-foreground hover:bg-background/80 dark:hover:bg-muted/40"
                                      disabled={fulfillmentStoreConfigLoading || fulfillmentModesBusy}
                                      aria-label={`Actions — ${mode.title}`}
                                    >
                                      <MoreHorizontal className="size-4" aria-hidden />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-44">
                                    {isSelected ? (
                                      <DropdownMenuItem
                                        disabled={
                                          fulfillmentModesBusy || selectedFulfillmentModes.size <= 1
                                        }
                                        onSelect={() => void deactivateFulfillmentMode(mode.id)}
                                      >
                                        Désactiver ce mode
                                      </DropdownMenuItem>
                                    ) : (
                                      <DropdownMenuItem
                                        disabled={
                                          fulfillmentModesBusy ||
                                          selectedFulfillmentModes.size >= FULFILLMENT_SELECTION_LIMIT
                                        }
                                        onSelect={() => void activateFulfillmentMode(mode.id)}
                                      >
                                        Activer ce mode
                                      </DropdownMenuItem>
                                    )}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              ) : null}
                              <button
                                type="button"
                                aria-pressed={isSelected}
                                aria-current={isConfigActive ? 'step' : undefined}
                                onClick={() => {
                                  startTransition(() => {
                                    setActiveConfigMode(mode.id)
                                  })
                                }}
                                disabled={
                                  Boolean(mode.disabled) ||
                                  fulfillmentStoreConfigLoading ||
                                  fulfillmentModesBusy
                                }
                                className={cn(
                                  'flex h-full min-h-[148px] w-full flex-col p-4 pt-5 pr-10 text-left transition-all duration-200',
                                  Boolean(mode.disabled) && 'cursor-not-allowed',
                                )}
                              >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 flex-1 items-center gap-2">
                                  {mode.icon}
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-[#1F2937] dark:text-foreground">
                                      {mode.title}
                                    </p>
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
                                  Confirmation COD :{' '}
                                  {selectedFcConfirmationMode === 'INTERNAL_TEAM' ? 'Votre équipe' : 'Fulfillment center'}
                                </p>
                              ) : null}
                              </button>
                            </div>
                          )
                        })}
                      </div>
                      <div className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-[0_1px_2px_rgba(31,41,55,0.04)] dark:shadow-none">
                        {fulfillmentInactivePreviewLocked ? (
                          <div
                            className="border-b border-amber-200/80 bg-amber-50/90 px-4 py-2 text-xs leading-snug text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-100"
                            role="status"
                          >
                            Limite de {FULFILLMENT_SELECTION_LIMIT} modèles actifs — désactivez un mode ci-dessus pour
                            en configurer un autre.
                          </div>
                        ) : null}
                        {activeConfigMode === 'FULFILLMENT_CENTER' ? (
                          <>
                            <div className="grid gap-5 p-4 sm:grid-cols-2 sm:gap-6">
                              <section className="min-w-0 space-y-2.5">
                                <h4 className="text-xs font-semibold tracking-tight text-foreground">
                                  Partenaire fulfillment
                                </h4>
                                <div className="grid grid-cols-2 gap-2">
                                  {fulfillmentCenterOptions.map((center) => {
                                    const active = selectedFulfillmentCenterId === center.id
                                    const isComingSoon = Boolean(center.comingSoon)
                                    return (
                                      <button
                                        key={center.id}
                                        type="button"
                                        aria-pressed={active}
                                        disabled={
                                          isComingSoon ||
                                          fulfillmentInactivePreviewLocked ||
                                          fulfillmentModesBusy
                                        }
                                        onClick={() => {
                                          if (isComingSoon || center.id === selectedFulfillmentCenterId) return
                                          setPendingFulfillmentCenterId(center.id)
                                        }}
                                        className={cn(
                                          'relative flex flex-col items-center justify-center gap-2.5 rounded-lg border px-3 py-4 text-center transition-all duration-200',
                                          isComingSoon &&
                                            'cursor-not-allowed border-dashed border-border/80 bg-muted/15 text-muted-foreground',
                                          !isComingSoon &&
                                            active &&
                                            'border-emerald-500/80 bg-emerald-50/90 shadow-[0_0_0_1px_rgba(16,185,129,0.25)] dark:border-emerald-600/60 dark:bg-emerald-950/35',
                                          !isComingSoon &&
                                            !active &&
                                            'border-border/80 bg-background hover:border-foreground/15 hover:bg-muted/25',
                                          !isComingSoon &&
                                            (fulfillmentInactivePreviewLocked || fulfillmentModesBusy) &&
                                            'cursor-not-allowed opacity-50',
                                        )}
                                      >
                                        {active && !isComingSoon ? (
                                          <Check
                                            className="absolute right-1.5 top-1.5 size-3.5 text-emerald-600 dark:text-emerald-400"
                                            aria-hidden
                                          />
                                        ) : null}
                                        {center.logoSrc ? (
                                          <img
                                            src={center.logoSrc}
                                            alt={center.logoWide ? center.name : ''}
                                            className={cn(
                                              center.logoWide
                                                ? 'h-10 w-full max-w-[11rem] object-contain object-center sm:h-11 sm:max-w-[12rem]'
                                                : 'size-9 rounded-lg object-contain',
                                              isComingSoon && 'opacity-40 grayscale',
                                            )}
                                            aria-hidden={!center.logoWide}
                                          />
                                        ) : (
                                          <span className="flex size-9 items-center justify-center rounded-lg bg-muted/40">
                                            <Package className="size-4 text-muted-foreground" aria-hidden />
                                          </span>
                                        )}
                                        {!center.logoWide ? (
                                          <span className="text-xs font-semibold leading-tight text-foreground">
                                            {center.name}
                                          </span>
                                        ) : null}
                                        {isComingSoon ? (
                                          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
                                            Bientôt
                                          </span>
                                        ) : null}
                                      </button>
                                    )
                                  })}
                                </div>
                              </section>

                              <section className="min-w-0 space-y-2.5">
                                <h4 className="text-xs font-semibold tracking-tight text-foreground">
                                  Confirmation COD
                                </h4>
                                <div className="space-y-2">
                                  {fcConfirmationHandlingOptions.map((item) => {
                                    const active = selectedFcConfirmationMode === item.id
                                    const Icon = item.id === 'INTERNAL_TEAM' ? UserRound : Package
                                    return (
                                      <button
                                        key={item.id}
                                        type="button"
                                        disabled={fulfillmentInactivePreviewLocked || fulfillmentModesBusy}
                                        aria-pressed={active}
                                        title={item.name}
                                        onClick={() => {
                                          if (item.id === selectedFcConfirmationMode) return
                                          setPendingFcConfirmationMode(item.id)
                                        }}
                                        className={cn(
                                          'flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-all duration-200',
                                          active
                                            ? 'border-emerald-500/80 bg-emerald-50/90 shadow-[0_0_0_1px_rgba(16,185,129,0.2)] dark:border-emerald-600/60 dark:bg-emerald-950/35'
                                            : 'border-border/80 bg-background hover:border-foreground/15 hover:bg-muted/20',
                                          (fulfillmentInactivePreviewLocked || fulfillmentModesBusy) &&
                                            'cursor-not-allowed opacity-50',
                                        )}
                                      >
                                        <span
                                          className={cn(
                                            'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md',
                                            active
                                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                                              : 'bg-muted/50 text-muted-foreground',
                                          )}
                                        >
                                          <Icon className="size-3.5" aria-hidden />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                          <span className="block text-xs font-semibold text-foreground">
                                            {item.shortName}
                                          </span>
                                          <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                                            {item.description}
                                          </span>
                                        </span>
                                        {active ? (
                                          <Check
                                            className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                                            aria-hidden
                                          />
                                        ) : null}
                                      </button>
                                    )
                                  })}
                                </div>
                              </section>
                            </div>
                          </>
                        ) : null}
                        {activeConfigMode === 'LIVRAISON_EXTERNE' ? (
                          <>
                            <div className="grid gap-5 p-4 sm:grid-cols-2 sm:gap-6">
                              <section className="min-w-0 space-y-2.5">
                                <h4 className="text-xs font-semibold tracking-tight text-foreground">
                                  Transporteur
                                </h4>
                                <div className="grid grid-cols-2 gap-2">
                                  {deliveryCompanyOptions.map((company) => {
                                    const active = selectedDeliveryCompanyId === company.id
                                    const isComingSoon = Boolean(company.comingSoon)
                                    return (
                                      <button
                                        key={company.id}
                                        type="button"
                                        aria-pressed={active}
                                        disabled={
                                          isComingSoon ||
                                          fulfillmentInactivePreviewLocked ||
                                          fulfillmentModesBusy
                                        }
                                        onClick={() => {
                                          if (isComingSoon || company.id === selectedDeliveryCompanyId) return
                                          setPendingDeliveryCompanyId(company.id)
                                        }}
                                        className={cn(
                                          'relative flex flex-col items-center justify-center gap-2.5 rounded-lg border px-3 py-4 text-center transition-all duration-200',
                                          isComingSoon &&
                                            'cursor-not-allowed border-dashed border-border/80 bg-muted/15 text-muted-foreground',
                                          !isComingSoon &&
                                            active &&
                                            'border-emerald-500/80 bg-emerald-50/90 shadow-[0_0_0_1px_rgba(16,185,129,0.25)] dark:border-emerald-600/60 dark:bg-emerald-950/35',
                                          !isComingSoon &&
                                            !active &&
                                            'border-border/80 bg-background hover:border-foreground/15 hover:bg-muted/25',
                                          !isComingSoon &&
                                            (fulfillmentInactivePreviewLocked || fulfillmentModesBusy) &&
                                            'cursor-not-allowed opacity-50',
                                        )}
                                      >
                                        {active && !isComingSoon ? (
                                          <Check
                                            className="absolute right-1.5 top-1.5 size-3.5 text-emerald-600 dark:text-emerald-400"
                                            aria-hidden
                                          />
                                        ) : null}
                                        {company.logoSrc ? (
                                          <img
                                            src={company.logoSrc}
                                            alt={company.logoWide ? company.name : ''}
                                            className={cn(
                                              company.logoWide
                                                ? 'h-11 w-full max-w-[12rem] object-contain object-center sm:h-12 sm:max-w-[13rem]'
                                                : 'h-11 w-full max-w-[6.5rem] object-contain object-center sm:h-12 sm:max-w-[7rem]',
                                              isComingSoon && 'opacity-40 grayscale',
                                            )}
                                            aria-hidden={!company.logoWide}
                                          />
                                        ) : (
                                          <span className="flex size-12 items-center justify-center rounded-lg bg-muted/40 text-muted-foreground">
                                            {isComingSoon ? (
                                              <Package className="size-4" aria-hidden />
                                            ) : (
                                              <Truck className="size-4" aria-hidden />
                                            )}
                                          </span>
                                        )}
                                        {!company.logoWide ? (
                                          <span className="text-[11px] font-semibold leading-tight text-foreground">
                                            {company.name}
                                          </span>
                                        ) : null}
                                        {isComingSoon ? (
                                          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
                                            Bientôt
                                          </span>
                                        ) : null}
                                      </button>
                                    )
                                  })}
                                </div>
                              </section>

                              <section className="min-w-0 space-y-2.5">
                                <h4 className="text-xs font-semibold tracking-tight text-foreground">
                                  Stock &amp; préparation
                                </h4>
                                <div className="flex gap-3 rounded-lg border border-border/80 bg-background px-3 py-2.5">
                                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted/50 text-muted-foreground">
                                    <Warehouse className="size-3.5" aria-hidden />
                                  </span>
                                  <p className="text-[11px] leading-snug text-muted-foreground">
                                    <span className="font-semibold text-foreground">Stock géré dans l&apos;ERP.</span>{' '}
                                    Inventaire pour les quantités ; Shopify sert au catalogue. La préparation reste
                                    interne avant remise au transporteur.
                                  </p>
                                </div>
                              </section>
                            </div>
                          </>
                        ) : null}
                        {activeConfigMode === 'LIVRAISON_INTERNE' ? (
                          <>
                            <div className="grid gap-5 p-4 sm:grid-cols-2 sm:gap-6">
                              <section className="min-w-0 space-y-2.5">
                                <h4 className="text-xs font-semibold tracking-tight text-foreground">
                                  Équipe livraison
                                </h4>
                                {internalDeliveryTeamLoading ? (
                                  <div className="flex items-center gap-3 rounded-lg border border-border/80 bg-background px-3 py-2.5">
                                    <AfterLeadLoadingMark size="sm" aria-hidden />
                                    <p className="text-[11px] text-muted-foreground">
                                      Vérification de vos livreurs…
                                    </p>
                                  </div>
                                ) : internalDeliveryTeamAssigned === false ? (
                                  <div className="flex gap-3 rounded-lg border border-amber-300/80 bg-amber-50/90 px-3 py-2.5 dark:border-amber-800/50 dark:bg-amber-950/30">
                                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                                      <UserRound className="size-3.5" aria-hidden />
                                    </span>
                                    <p className="text-[11px] leading-snug text-amber-950 dark:text-amber-100">
                                      <span className="font-semibold">Aucun livreur assigné.</span>{' '}
                                      Ajoutez des livreurs à votre équipe pour activer la livraison interne.
                                    </p>
                                  </div>
                                ) : (
                                  <div className="flex gap-3 rounded-lg border border-emerald-500/80 bg-emerald-50/90 px-3 py-2.5 dark:border-emerald-600/60 dark:bg-emerald-950/35">
                                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                                      <Check className="size-3.5" aria-hidden />
                                    </span>
                                    <p className="text-[11px] leading-snug text-emerald-950 dark:text-emerald-100">
                                      <span className="font-semibold">Livreurs assignés.</span>{' '}
                                      Vos équipes gèrent préparation et livraison.
                                    </p>
                                  </div>
                                )}
                              </section>

                              <section className="min-w-0 space-y-2.5">
                                <h4 className="text-xs font-semibold tracking-tight text-foreground">
                                  Fonctionnement
                                </h4>
                                <div className="flex gap-3 rounded-lg border border-border/80 bg-background px-3 py-2.5">
                                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted/50 text-muted-foreground">
                                    <UserRound className="size-3.5" aria-hidden />
                                  </span>
                                  <p className="text-[11px] leading-snug text-muted-foreground">
                                    <span className="font-semibold text-foreground">100 % interne.</span>{' '}
                                    Stock, préparation et tournées de livraison sont opérés par vos équipes, sans
                                    partenaire externe.
                                  </p>
                                </div>
                              </section>
                            </div>
                          </>
                        ) : null}
                        {activeConfigMode === 'ERP_FULL_SERVICE' ? (
                          <div className="rounded-lg border border-dashed border-border/80 bg-muted/10 p-4 text-xs text-muted-foreground">
                            Ce mode sera activé prochainement avec un onboarding dédié.
                          </div>
                        ) : null}
                      </div>
                          {fulfillmentModesBusy ? (
                            <div className="absolute inset-0 z-[2] flex flex-col items-center justify-center rounded-xl bg-white/80 backdrop-blur-[1px] dark:bg-background/80">
                              <AfterLeadLoadingMark size="lg" />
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
                      {token && selectedFulfillmentChannelIntegrationId.trim() ? (
                        <FulfillmentCostSettingsBlock
                          token={token}
                          channelIntegrationId={selectedFulfillmentChannelIntegrationId}
                          configMode={activeConfigMode}
                          fulfillmentCenterConfirmationMode={selectedFcConfirmationMode || null}
                          selectedFulfillmentCenterId={selectedFulfillmentCenterId}
                          selectedDeliveryCompanyId={selectedDeliveryCompanyId}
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
