import { useQuery } from '@tanstack/react-query'

import { fetchOfferCatalog } from '@/lib/offers-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

/**
 * The whole active catalogue for « + Ajouter » (« Tous les produits »): one fetch when the popover opens, filtered locally
 * while typing. Live stock: short stale time, no polling. A failure just hides the section.
 */
export function useOfferCatalog(token: string | null, enabled: boolean) {
  const scope = useQueryScope()
  const q = useQuery({
    queryKey: scope ? queryKeys.confirmation.offerCatalog(scope) : ['confirmation', 'offerCatalog', 'off'],
    queryFn: () => fetchOfferCatalog(token!),
    enabled: Boolean(enabled && token && scope),
    staleTime: 10_000,
    gcTime: 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  })
  return { items: q.data?.items ?? [], isLoading: q.isLoading, isFetching: q.isFetching }
}
