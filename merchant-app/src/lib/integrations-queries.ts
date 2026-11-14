import { useQuery, useQueryClient } from '@tanstack/react-query'

import { fetchConnectionStates, type CatalogConnectionBadge } from '@/lib/apps-api'
import {
  fetchIntegrationsCatalog,
  fetchUnifiedConnections,
  type IntegrationCatalogEntry,
  type UnifiedConnectionRow,
} from '@/lib/integrations-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'

/** Fresh on every mount — status must not flash from a warm empty cache. */
export const CONNECTION_STATES_STALE_MS = 30_000
export const CONNECTION_STATES_GC_MS = 5 * 60_000

function enabled(token: string | null, scope: QueryScope | null) {
  return Boolean(token && scope)
}

/** Bulk provider badges: count + state + lastSync (apps, carriers, Shipper). */
export function useConnectionStatesQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope
      ? queryKeys.integrations.connectionStates(scope)
      : ['integrations', 'connectionStates', 'disabled'],
    queryFn: () => fetchConnectionStates(token!),
    enabled: enabled(token, scope),
    staleTime: CONNECTION_STATES_STALE_MS,
    gcTime: CONNECTION_STATES_GC_MS,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  })
}

export function useUnifiedConnectionsQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope
      ? queryKeys.integrations.connections(scope)
      : ['integrations', 'connections', 'disabled'],
    queryFn: () => fetchUnifiedConnections(token!),
    enabled: enabled(token, scope),
    staleTime: CONNECTION_STATES_STALE_MS,
    gcTime: CONNECTION_STATES_GC_MS,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  })
}

export function useIntegrationsCatalogQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope
      ? queryKeys.integrations.catalog(scope)
      : ['integrations', 'catalog', 'disabled'],
    queryFn: () => fetchIntegrationsCatalog(token!),
    enabled: enabled(token, scope),
    staleTime: CONNECTION_STATES_STALE_MS,
    gcTime: CONNECTION_STATES_GC_MS,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  })
}

/** After connect / disconnect / sync — refresh every surface that shows status. */
export function useInvalidateConnectionStates() {
  const queryClient = useQueryClient()
  return (scope: QueryScope | null) => {
    if (!scope) return Promise.resolve()
    return queryClient.invalidateQueries({ queryKey: queryKeys.integrations.all(scope) })
  }
}

export function providerIsConnected(badge: CatalogConnectionBadge | undefined): boolean {
  if (!badge) return false
  return badge.count > 0 && (badge.state === 'CONNECTED' || badge.state === 'EXPIRED')
}

export type { CatalogConnectionBadge, IntegrationCatalogEntry, UnifiedConnectionRow }
