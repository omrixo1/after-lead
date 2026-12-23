import { keepPreviousData, useQuery, type QueryClient } from '@tanstack/react-query'

import {
  fetchDashboardAttention,
  fetchDashboardOverview,
  type DashboardOverview,
  type DashboardQuery,
} from '@/lib/dashboard-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'
import { refetchIfRestored } from '@/lib/query-persist'
import { useStoreScope } from '@/lib/use-store-scope'

export const DASHBOARD_STALE_MS = 30_000

/** Figures painted from disk refetch at once; otherwise the usual « stale » rule. */
const refetchRestoredOrStale = (query: { state: { dataUpdatedAt: number } }) => refetchIfRestored(query) || true

/** Accueil filters before the user touches anything (30 days, created date, everyone, all shops). */
export const HOME_DEFAULT_DASH_FILTERS: DashboardQuery = {
  preset: '30d',
  dateBase: 'created',
  memberIds: [],
  connectionId: null,
  provider: null,
}

function attentionOptions(token: string | null, scope: QueryScope | null, filters: DashboardQuery) {
  const attentionFilters = {
    memberIds: filters.memberIds,
    connectionId: filters.connectionId,
    provider: filters.provider,
    boutiqueId: filters.boutiqueId,
  }
  return {
    queryKey: scope ? queryKeys.dashboard.attention(scope, attentionFilters) : ['dashboard', 'attention', 'disabled'],
    queryFn: () => fetchDashboardAttention(token!, filters),
    staleTime: DASHBOARD_STALE_MS,
    gcTime: 30 * 60_000,
  }
}

function overviewOptions(token: string | null, scope: QueryScope | null, filters: DashboardQuery) {
  return {
    queryKey: scope
      ? queryKeys.dashboard.overview(scope, filters as Record<string, unknown>)
      : ['dashboard', 'overview', 'disabled'],
    queryFn: () => fetchDashboardOverview(token!, filters),
    staleTime: DASHBOARD_STALE_MS,
    gcTime: 30 * 60_000,
  }
}

/** Fast Accueil cards — does not wait on overview period aggregates. */
export function useDashboardAttentionQuery(
  token: string | null,
  scope: QueryScope | null,
  baseFilters: DashboardQuery,
) {
  const { boutiqueId } = useStoreScope()
  return useQuery({
    ...attentionOptions(token, scope, { ...baseFilters, boutiqueId }),
    enabled: Boolean(token && scope),
    placeholderData: keepPreviousData,
    refetchOnMount: refetchRestoredOrStale,
    refetchOnWindowFocus: false,
  })
}

export function useDashboardOverviewQuery(
  token: string | null,
  scope: QueryScope | null,
  baseFilters: DashboardQuery,
) {
  const { boutiqueId } = useStoreScope()
  return useQuery({
    ...overviewOptions(token, scope, { ...baseFilters, boutiqueId }),
    enabled: Boolean(token && scope),
    placeholderData: keepPreviousData,
    refetchOnMount: refetchRestoredOrStale,
    refetchOnWindowFocus: false,
  })
}

/** Sidebar hover / focus on Accueil: warm the default cards + charts. */
export function prefetchHomeDashboard(
  queryClient: QueryClient,
  token: string,
  scope: QueryScope,
  boutiqueId: string | null | undefined,
) {
  const filters = { ...HOME_DEFAULT_DASH_FILTERS, boutiqueId }
  void queryClient.prefetchQuery(attentionOptions(token, scope, filters))
  void queryClient.prefetchQuery(overviewOptions(token, scope, filters))
}

export type { DashboardOverview, DashboardQuery }
