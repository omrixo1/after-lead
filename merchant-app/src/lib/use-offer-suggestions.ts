import { useQuery } from '@tanstack/react-query'

import { fetchOfferSuggestions } from '@/lib/offers-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

/**
 * Cross-sell products for « + Ajouter »: the admin's « Produits suggérés » of the order's products, else the top 3
 * sellers. Fetched once when the popover opens, then cached a minute; no polling. A failure just hides the section.
 */
export function useOfferSuggestions(token: string | null, productIds: string[], enabled: boolean) {
  const scope = useQueryScope()
  const ids = [...new Set(productIds.filter(Boolean))].sort()
  const q = useQuery({
    queryKey: scope ? queryKeys.confirmation.offerSuggestions(scope, ids.join(',')) : ['confirmation', 'offerSuggestions', 'off'],
    queryFn: () => fetchOfferSuggestions(token!, ids),
    enabled: Boolean(enabled && token && scope),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  })
  return { items: q.data?.items ?? [], isLoading: q.isLoading, isFetching: q.isFetching }
}
