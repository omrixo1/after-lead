import { keepPreviousData, useQuery } from '@tanstack/react-query'

import {
  fetchDashboardOverview,
  type DashboardOverview,
  type DashboardQuery,
} from '@/lib/dashboard-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'

export const DASHBOARD_STALE_MS = 30_000

export function useDashboardOverviewQuery(
  token: string | null,
  scope: QueryScope | null,
  filters: DashboardQuery,
) {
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
