import { useQuery } from '@tanstack/react-query'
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
  channelIntegrationsQueryKey,
  listInventoryChannelIntegrations,
} from '@/lib/inventory-api'
import { getPackPickHasActive } from '@/lib/pack-pick-api'
import { getReturnsHasActive } from '@/lib/returns-api'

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
    staleTime: 60_000,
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
    if (refreshTick > 0) {
      void integrationsQ.refetch()
    }
  }, [refreshTick, integrationsQ.refetch])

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

    ;(async () => {
      try {
        const activeDomain = activeShopDomain?.trim().toLowerCase() ?? null
        const hasConnectedStore = integrations.length > 0
        if (!hasConnectedStore) {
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
          return
        }
        const selectedIntegrationId =
          activeDomain
            ? integrations.find(
                (i) =>
                  i.type === 'SHOPIFY' &&
                  (i.shopDomain ?? '').trim().toLowerCase() === activeDomain,
              )?.id
            : undefined
        const [s, packActive, returnsActive] = await Promise.all([
          getFulfillmentAppSettings(token, {
            force: refreshTick > 0,
            channelIntegrationId: selectedIntegrationId,
          }),
          getPackPickHasActive(token).catch(() => ({ hasActive: false })),
          getReturnsHasActive(token).catch(() => ({ hasActive: false })),
        ])
        if (cancelled) return
        const activeModes = s.fulfillmentActiveModes ?? []
        const active = new Set(activeModes)
        const fcConfMode = s.fulfillmentCenterConfirmationMode
        const hasActivePackPickOrders = packActive.hasActive
        const hasActiveReturns = returnsActive.hasActive
        const deliveryModesActive =
          active.has('LIVRAISON_INTERNE') || active.has('LIVRAISON_EXTERNE')

        const showConfirmationPage =
          active.has('LIVRAISON_INTERNE') ||
          active.has('LIVRAISON_EXTERNE') ||
          (active.has('FULFILLMENT_CENTER') && fcConfMode === 'INTERNAL_TEAM')

        const showInventoryPage = deliveryModesActive

        const showDeliveryPage =
          deliveryModesActive || hasActivePackPickOrders || hasActiveReturns

        const deliveryDropdownOptions: Array<
          'internal' | 'externe' | 'fulfillment'
        > = []
        if (active.has('LIVRAISON_INTERNE') || hasActivePackPickOrders) {
          deliveryDropdownOptions.push('internal')
        }
        if (active.has('LIVRAISON_EXTERNE') || hasActivePackPickOrders) {
          deliveryDropdownOptions.push('externe')
        }
        if (active.has('FULFILLMENT_CENTER')) deliveryDropdownOptions.push('fulfillment')

        const next: FulfillmentNavigationPayload = {
          hasConnectedStore: true,
          showConfirmationPage,
          showInventoryPage,
          showDeliveryPage,
          deliveryDropdownOptions,
        }
        setValueState(next)
        writeFulfillmentNavigationCache(token, activeShopDomain, next)
      } catch {
        if (!cancelled && !cachedNav) setValueState(null)
      } finally {
        if (!cancelled) setHydrated(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    activeShopDomain,
    integrationsQ.data,
    integrationsQ.isError,
    integrationsQ.isLoading,
    refreshTick,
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
