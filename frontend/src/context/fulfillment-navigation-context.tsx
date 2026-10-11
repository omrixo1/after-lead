import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  ACTIVE_SHOPIFY_SHOP_CHANGED_EVENT,
  getActiveShopifyShopDomain,
} from '@/lib/active-shopify-shop'
import { getFulfillmentAppSettings } from '@/lib/app-settings-api'
import { onFulfillmentChanged } from '@/lib/fulfillment-events'
import {
  readFulfillmentNavigationCache,
  writeFulfillmentNavigationCache,
} from '@/lib/fulfillment-navigation-cache'
import {
  CHANNEL_INTEGRATIONS_STALE_MS,
  channelIntegrationsQueryKey,
  listInventoryChannelIntegrations,
} from '@/lib/inventory-api'
import {
  COD_SOURCES_STALE_MS,
  codSourcesQueryKey,
  fetchCodSources,
  invalidateCodSourcesSessionCache,
} from '@/lib/cod-sources-queries'
import { getPackPickHasActive } from '@/lib/pack-pick-api'
import { getReturnsHasActive } from '@/lib/returns-api'

const FULFILLMENT_HAS_ACTIVE_STALE_MS = 2 * 60 * 1000

function optimisticFulfillmentNavigation(
  hasConnectedStore: boolean,
): FulfillmentNavigationPayload {
  return {
    hasConnectedStore,
    showConfirmationPage: hasConnectedStore,
    showInventoryPage: hasConnectedStore,
    showDeliveryPage: hasConnectedStore,
    deliveryDropdownOptions: hasConnectedStore
      ? ['internal', 'externe', 'fulfillment']
      : [],
  }
}

function buildFulfillmentNavigationPayload(args: {
  settings: Awaited<ReturnType<typeof getFulfillmentAppSettings>>
  packActive: boolean
  returnsActive: boolean
}): FulfillmentNavigationPayload {
  const activeModes = args.settings.fulfillmentActiveModes ?? []
  const active = new Set(activeModes)
  const fcConfMode = args.settings.fulfillmentCenterConfirmationMode
  const deliveryModesActive =
    active.has('LIVRAISON_INTERNE') || active.has('LIVRAISON_EXTERNE')

  const showConfirmationPage =
    active.has('LIVRAISON_INTERNE') ||
    active.has('LIVRAISON_EXTERNE') ||
    (active.has('FULFILLMENT_CENTER') && fcConfMode === 'INTERNAL_TEAM')

  const showInventoryPage = deliveryModesActive

  const showDeliveryPage =
    deliveryModesActive || args.packActive || args.returnsActive

  const deliveryDropdownOptions: Array<'internal' | 'externe' | 'fulfillment'> = []
  if (active.has('LIVRAISON_INTERNE') || args.packActive) {
    deliveryDropdownOptions.push('internal')
  }
  if (active.has('LIVRAISON_EXTERNE') || args.packActive) {
    deliveryDropdownOptions.push('externe')
  }
  if (active.has('FULFILLMENT_CENTER')) deliveryDropdownOptions.push('fulfillment')

  return {
    hasConnectedStore: true,
    showConfirmationPage,
    showInventoryPage,
    showDeliveryPage,
    deliveryDropdownOptions,
  }
}

/** Alimente les pages (ex. Delivery) pour afficher un état « module désactivé » sans masquer la navigation. */
export type FulfillmentNavigationValue = {
  /** False pendant le chargement ou refetch (boutique active, événement fulfilment). */
  isReady: boolean
  hasConnectedStore: boolean
  showConfirmationPage: boolean
  showInventoryPage: boolean
  showDeliveryPage: boolean
  /** Options de livraison disponibles dans la table/modale confirmation COD. */
  deliveryDropdownOptions: Array<'internal' | 'externe' | 'fulfillment'>
}

export type FulfillmentNavigationPayload = Omit<FulfillmentNavigationValue, 'isReady'>

const FulfillmentNavigationContext = createContext<FulfillmentNavigationValue>({
  isReady: false,
  hasConnectedStore: true,
  showConfirmationPage: true,
  showInventoryPage: true,
  showDeliveryPage: true,
  deliveryDropdownOptions: ['internal', 'externe', 'fulfillment'],
})

export function FulfillmentNavigationProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const { token, user } = useAuth()
  const tenantId = user?.tenantId
  const [activeShopDomain, setActiveShopDomain] = useState<string | null>(
    getActiveShopifyShopDomain(),
  )
  const [valueState, setValueState] = useState<FulfillmentNavigationPayload | null>(
    null,
  )
  const [hydrated, setHydrated] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)

  const integrationsQ = useQuery({
    queryKey: channelIntegrationsQueryKey(tenantId),
    queryFn: () => listInventoryChannelIntegrations(token!, tenantId),
    enabled: Boolean(token),
    staleTime: CHANNEL_INTEGRATIONS_STALE_MS,
    refetchOnWindowFocus: false,
  })

  const hasActiveQueriesEnabled = Boolean(
    token && integrationsQ.data !== undefined && integrationsQ.data.length > 0,
  )

  const packPickActiveQ = useQuery({
    queryKey: ['fulfillment', 'pack-pick-has-active', tenantId ?? ''],
    queryFn: () => getPackPickHasActive(token!, tenantId).catch(() => ({ hasActive: false })),
    enabled: hasActiveQueriesEnabled,
    staleTime: FULFILLMENT_HAS_ACTIVE_STALE_MS,
    refetchOnWindowFocus: false,
  })

  const returnsActiveQ = useQuery({
    queryKey: ['fulfillment', 'returns-has-active', tenantId ?? ''],
    queryFn: () => getReturnsHasActive(token!, tenantId).catch(() => ({ hasActive: false })),
    enabled: hasActiveQueriesEnabled,
    staleTime: FULFILLMENT_HAS_ACTIVE_STALE_MS,
    refetchOnWindowFocus: false,
  })

  useEffect(() => {
    const sync = () => setActiveShopDomain(getActiveShopifyShopDomain())
    window.addEventListener('storage', sync)
    window.addEventListener(ACTIVE_SHOPIFY_SHOP_CHANGED_EVENT, sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener(ACTIVE_SHOPIFY_SHOP_CHANGED_EVENT, sync)
    }
  }, [])

  useEffect(() => {
    return onFulfillmentChanged(() => {
      setRefreshTick((v) => v + 1)
    })
  }, [])

  useEffect(() => {
    if (!token) return
    void queryClient.prefetchQuery({
      queryKey: codSourcesQueryKey(tenantId),
      queryFn: () => fetchCodSources(token, tenantId),
      staleTime: COD_SOURCES_STALE_MS,
    })
  }, [token, tenantId, queryClient])

  useEffect(() => {
    if (refreshTick > 0) {
      invalidateCodSourcesSessionCache()
      void queryClient.invalidateQueries({ queryKey: ['cod-sources'] })
      void integrationsQ.refetch()
      void queryClient.invalidateQueries({
        queryKey: ['fulfillment', 'pack-pick-has-active', tenantId ?? ''],
      })
      void queryClient.invalidateQueries({
        queryKey: ['fulfillment', 'returns-has-active', tenantId ?? ''],
      })
    }
  }, [refreshTick, queryClient, tenantId])

  useEffect(() => {
    if (!token) {
      setValueState(null)
      setHydrated(true)
      return
    }
    let cancelled = false
    const cachedNav = readFulfillmentNavigationCache(token, activeShopDomain)
    if (cachedNav) {
      setValueState(cachedNav)
      setHydrated(true)
    } else {
      setHydrated(false)
    }

    const integrations = integrationsQ.data
    if (integrations === undefined) {
      if (!integrationsQ.isLoading && integrationsQ.isError) {
        if (!cancelled && !cachedNav) setValueState(null)
        if (!cancelled) setHydrated(true)
      }
      return
    }

    if (integrations.length === 0) {
      if (cancelled) return
      const empty: FulfillmentNavigationPayload = {
        hasConnectedStore: false,
        showConfirmationPage: false,
        showInventoryPage: false,
        showDeliveryPage: false,
        deliveryDropdownOptions: [],
      }
      setValueState(empty)
      writeFulfillmentNavigationCache(token, activeShopDomain, empty)
      setHydrated(true)
      return
    }

    if (!cachedNav && !cancelled) {
      setValueState(optimisticFulfillmentNavigation(true))
      setHydrated(true)
    }

    ;(async () => {
      try {
        const activeDomain = activeShopDomain?.trim().toLowerCase() ?? null
        const selectedIntegrationId =
          activeDomain
            ? integrations.find(
                (i) =>
                  i.type === 'SHOPIFY' &&
                  (i.shopDomain ?? '').trim().toLowerCase() === activeDomain,
              )?.id
            : undefined
        const s = await getFulfillmentAppSettings(token, {
          force: refreshTick > 0,
          channelIntegrationId: selectedIntegrationId,
        })
        if (cancelled) return
        const next = buildFulfillmentNavigationPayload({
          settings: s,
          packActive: packPickActiveQ.data?.hasActive ?? false,
          returnsActive: returnsActiveQ.data?.hasActive ?? false,
        })
        setValueState(next)
        writeFulfillmentNavigationCache(token, activeShopDomain, next)
      } catch {
        if (!cancelled && !cachedNav) {
          setValueState(optimisticFulfillmentNavigation(true))
        }
      } finally {
        if (!cancelled) setHydrated(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    activeShopDomain,
    hasActiveQueriesEnabled,
    integrationsQ.data,
    integrationsQ.isError,
    integrationsQ.isLoading,
    packPickActiveQ.data,
    packPickActiveQ.isLoading,
    refreshTick,
    returnsActiveQ.data,
    returnsActiveQ.isLoading,
    token,
  ])

  const value = useMemo<FulfillmentNavigationValue>(
    () => ({
      isReady: hydrated,
      hasConnectedStore: valueState?.hasConnectedStore ?? true,
      showConfirmationPage: valueState?.showConfirmationPage ?? true,
      showInventoryPage: valueState?.showInventoryPage ?? true,
      showDeliveryPage: valueState?.showDeliveryPage ?? true,
      deliveryDropdownOptions:
        valueState?.deliveryDropdownOptions ?? [
          'internal',
          'externe',
          'fulfillment',
        ],
    }),
    [hydrated, valueState],
  )

  return (
    <FulfillmentNavigationContext.Provider value={value}>{children}</FulfillmentNavigationContext.Provider>
  )
}

export function useFulfillmentNavigation(): FulfillmentNavigationValue {
  return useContext(FulfillmentNavigationContext)
}
