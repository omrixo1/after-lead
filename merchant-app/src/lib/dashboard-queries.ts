import { keepPreviousData, useQuery } from '@tanstack/react-query'

import {
  fetchDashboardAttention,
  fetchDashboardOverview,
  type DashboardOverview,
  type DashboardQuery,
} from '@/lib/dashboard-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'
import { useStoreScope } from '@/lib/use-store-scope'

export const DASHBOARD_STALE_MS = 30_000

/** Fast Accueil cards — does not wait on overview period aggregates. */
export function useDashboardAttentionQuery(
  token: string | null,
  scope: QueryScope | null,
  baseFilters: DashboardQuery,
) {
  const { boutiqueId } = useStoreScope()
  const filters = { ...baseFilters, boutiqueId }
  const attentionFilters = {
    memberIds: filters.memberIds,
    connectionId: filters.connectionId,
    provider: filters.provider,
    boutiqueId,
  }
  return useQuery({
    queryKey: scope
      ? queryKeys.dashboard.attention(scope, attentionFilters)
      : ['dashboard', 'attention', 'disabled'],
    queryFn: () => fetchDashboardAttention(token!, filters),
    enabled: Boolean(token && scope),
    staleTime: DASHBOARD_STALE_MS,
    gcTime: 30 * 60_000,
    placeholderData: keepPreviousData,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  })
}

export function useDashboardOverviewQuery(
  token: string | null,
  scope: QueryScope | null,
  baseFilters: DashboardQuery,
) {
  const { boutiqueId } = useStoreScope()
  const filters = { ...baseFilters, boutiqueId }
  return useQuery({
    queryKey: scope
      ? queryKeys.dashboard.overview(scope, filters as Record<string, unknown>)
      : ['dashboard', 'overview', 'disabled'],
    queryFn: () => fetchDashboardOverview(token!, filters),
    enabled: Boolean(token && scope),
    staleTime: DASHBOARD_STALE_MS,
    gcTime: 30 * 60_000,
    placeholderData: keepPreviousData,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
  })
}

export type { DashboardOverview, DashboardQuery }
