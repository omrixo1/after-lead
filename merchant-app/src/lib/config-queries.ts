import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'

import { getAiStatus, type AiPublicStatus } from '@/lib/ask-ai-api'
import {
  fetchConfirmationSettings,
  type TenantConfirmationSettings,
} from '@/lib/confirmation-api'
import {
  fetchInventorySettings,
  fetchWarehouses,
  type InventorySettings,
  type WarehouseRow,
} from '@/lib/inventory-api'
import { fetchOrderSources, type OrdersSourcesResponse } from '@/lib/orders-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'
import {
  fetchBoutiques,
  fetchChannelOptions,
  type ChannelOptions,
} from '@/lib/sales-channels-api'
import { fetchShippingSettings, type ShippingSettings } from '@/lib/shipping-api'
import { fetchManualFeeDefault } from '@/lib/shipping-tariff-api'
import { fetchWorkflow, type WorkflowCatalog } from '@/lib/workflow-api'

/** Config/static: long SWR window; disk-persisted via persistQueryClient. */
export const CONFIG_STALE_MS = 30 * 60_000
export const CONFIG_GC_MS = 24 * 60 * 60_000

function configEnabled(token: string | null, scope: QueryScope | null) {
  return Boolean(token && scope)
}

export function useWorkflowQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope ? queryKeys.config.stages(scope) : ['config', 'stages', 'disabled'],
    queryFn: () => fetchWorkflow(token!),
    enabled: configEnabled(token, scope),
    staleTime: CONFIG_STALE_MS,
    gcTime: CONFIG_GC_MS,
    placeholderData: keepPreviousData,
    // Stage names/overrides drive every tab and pill: the disk copy paints first, then is always revalidated.
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  })
}

export function useChannelOptionsQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope ? queryKeys.config.channels(scope) : ['config', 'channels', 'disabled'],
    queryFn: () => fetchChannelOptions(token!),
    enabled: configEnabled(token, scope),
    // Short: shop create/restrict must show in the selector without a full logout.
    staleTime: 30_000,
    gcTime: CONFIG_GC_MS,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })
}

export function useBoutiquesQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope ? queryKeys.config.boutiques(scope) : ['config', 'boutiques', 'disabled'],
    queryFn: () => fetchBoutiques(token!),
    enabled: configEnabled(token, scope),
    staleTime: CONFIG_STALE_MS,
    gcTime: CONFIG_GC_MS,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  })
}

export function useShippingSettingsQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope
      ? queryKeys.config.settings(scope, 'shipping')
      : ['config', 'settings', 'shipping', 'disabled'],
    queryFn: () => fetchShippingSettings(token!),
    enabled: configEnabled(token, scope),
    staleTime: CONFIG_STALE_MS,
    gcTime: CONFIG_GC_MS,
    placeholderData: keepPreviousData,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  })
}

export function useInventorySettingsQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope
      ? queryKeys.config.settings(scope, 'inventory')
      : ['config', 'settings', 'inventory', 'disabled'],
    queryFn: () => fetchInventorySettings(token!),
    enabled: configEnabled(token, scope),
    staleTime: CONFIG_STALE_MS,
    gcTime: CONFIG_GC_MS,
    placeholderData: keepPreviousData,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  })
}

/** Delivery fee prefilled on a manual order for a store + zone (tariffs change rarely: a minute of cache). */
export function useManualFeeDefaultQuery(
  token: string | null,
  scope: QueryScope | null,
  zone: { boutiqueId?: string | null; governorate?: string | null; delegation?: string | null },
) {
  const boutiqueId = zone.boutiqueId ?? null
  const governorate = zone.governorate ?? null
  const delegation = zone.delegation ?? null
  return useQuery({
    queryKey: scope
      ? [...queryKeys.config.settings(scope, 'manualFee'), boutiqueId, governorate, delegation]
      : ['config', 'settings', 'manualFee', 'disabled'],
    queryFn: () => fetchManualFeeDefault(token!, { boutiqueId, governorate, delegation }),
    enabled: configEnabled(token, scope),
    staleTime: 60_000,
    gcTime: CONFIG_GC_MS,
    refetchOnWindowFocus: false,
  })
}

export function useConfirmationSettingsQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope
      ? queryKeys.config.settings(scope, 'confirmation')
      : ['config', 'settings', 'confirmation', 'disabled'],
    queryFn: () => fetchConfirmationSettings(token!),
    enabled: configEnabled(token, scope),
    staleTime: CONFIG_STALE_MS,
    gcTime: CONFIG_GC_MS,
    placeholderData: keepPreviousData,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  })
}

export function useOrderSourcesQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope
      ? queryKeys.config.settings(scope, 'orderSources')
      : ['config', 'settings', 'orderSources', 'disabled'],
    queryFn: () => fetchOrderSources(token!),
    enabled: configEnabled(token, scope),
    staleTime: CONFIG_STALE_MS,
    gcTime: CONFIG_GC_MS,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  })
}

export function useWarehousesQuery(
  token: string | null,
  scope: QueryScope | null,
  includeArchived = false,
) {
  return useQuery({
    queryKey: scope
      ? [...queryKeys.config.warehouses(scope), { includeArchived }]
      : ['config', 'warehouses', 'disabled'],
    queryFn: () => fetchWarehouses(token!, includeArchived),
    enabled: configEnabled(token, scope),
    staleTime: CONFIG_STALE_MS,
    gcTime: CONFIG_GC_MS,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  })
}

/**
 * Assistant availability (always fetched while signed in so « Désactivé — masqué »
 * can hide the topbar / ⌘J without opening the panel first).
 */
export function useAiStatusQuery(token: string | null, scope: QueryScope | null, wanted = true) {
  return useQuery({
    queryKey: scope ? queryKeys.config.aiStatus(scope) : ['config', 'aiStatus', 'disabled'],
    queryFn: () => getAiStatus(token!),
    enabled: configEnabled(token, scope) && wanted,
    // Short cache so access changes (Activé / masqué) show on the next focus/refresh without logout.
    staleTime: 30_000,
    gcTime: CONFIG_GC_MS,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  })
}

/** Invalidate all persistable config for this scope (after settings mutations). */
export function useInvalidateConfig() {
  const queryClient = useQueryClient()
  return (scope: QueryScope) =>
    queryClient.invalidateQueries({ queryKey: queryKeys.config.all(scope) })
}

/** Shared config reads — dedupe parallel callers via TanStack (never raw `fetch*` in effects). */
export async function ensureInventorySettings(token: string, scope: QueryScope) {
  const { queryClient } = await import('@/lib/query-client')
  return queryClient.fetchQuery({
    queryKey: queryKeys.config.settings(scope, 'inventory'),
    queryFn: () => fetchInventorySettings(token),
    staleTime: CONFIG_STALE_MS,
  })
}

export async function ensureOrderSources(token: string, scope: QueryScope) {
  const { queryClient } = await import('@/lib/query-client')
  return queryClient.fetchQuery({
    queryKey: queryKeys.config.settings(scope, 'orderSources'),
    queryFn: () => fetchOrderSources(token),
    staleTime: CONFIG_STALE_MS,
  })
}

export type {
  AiPublicStatus,
  ChannelOptions,
  InventorySettings,
  TenantConfirmationSettings,
  OrdersSourcesResponse,
  ShippingSettings,
  WarehouseRow,
  WorkflowCatalog,
}
