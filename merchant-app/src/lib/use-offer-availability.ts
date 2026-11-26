import { useQuery } from '@tanstack/react-query'

import { fetchOfferAvailability, type VariantAvailability } from '@/lib/offers-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

/**
 * Free units and ready bag sizes of variants, for the « + Ajouter » offer chips. Live stock: short stale time, fetched
 * only while the popover is open (`enabled`), no polling.
 */
export function useOfferAvailability(token: string | null, variantIds: string[], enabled: boolean) {
  const scope = useQueryScope()
  const ids = [...new Set(variantIds.filter(Boolean))].sort()
  const q = useQuery({
    queryKey: scope ? queryKeys.confirmation.offerStock(scope, ids.join(',')) : ['confirmation', 'offerStock', 'off'],
    queryFn: () => fetchOfferAvailability(token!, ids),
    enabled: Boolean(enabled && token && scope && ids.length),
    staleTime: 5_000,
    gcTime: 60_000,
    refetchOnWindowFocus: false,
    // Only decorates the chips: on failure they simply stay enabled, so do not keep them waiting on retries.
    retry: 1,
  })
  const byVariant = new Map<string, VariantAvailability>()
  for (const item of q.data?.items ?? []) byVariant.set(item.variantId, item)
  return {
    availabilityOf: (variantId: string) => byVariant.get(variantId),
    /** First load only: a refresh keeps showing the previous data. */
    isLoading: q.isLoading,
  }
}
