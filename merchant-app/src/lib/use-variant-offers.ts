import { useQuery } from '@tanstack/react-query'

import { CONFIG_GC_MS } from '@/lib/config-queries'
import { fetchVariantOffers, type VariantOffers } from '@/lib/offers-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

export const OFFERS_STALE_MS = 60_000

/** Offers (sizes, price / % per size) of variants, by variant id. Config data: cached, no polling. */
export function useVariantOffers(token: string | null, variantIds: string[]) {
  const scope = useQueryScope()
  const ids = [...new Set(variantIds.filter(Boolean))].sort()
  const q = useQuery({
    queryKey: scope ? queryKeys.config.settings(scope, `offers:${ids.join(',')}`) : ['config', 'offers', 'off'],
    queryFn: () => fetchVariantOffers(token!, ids),
    enabled: Boolean(token && scope && ids.length),
    staleTime: OFFERS_STALE_MS,
    gcTime: CONFIG_GC_MS,
    refetchOnWindowFocus: false,
  })
  const byVariant = new Map<string, VariantOffers>()
  for (const item of q.data?.items ?? []) byVariant.set(item.variantId, item)
  return { offersOf: (variantId: string | null | undefined) => (variantId ? byVariant.get(variantId) : undefined), isLoading: q.isLoading }
}

/** After an offer edit (product card, workspace defaults): drop every cached offers list. */
export function invalidateVariantOffers(qc: import('@tanstack/react-query').QueryClient) {
  return qc.invalidateQueries({
    predicate: (q) => {
      const last = String(q.queryKey[q.queryKey.length - 1] ?? '')
      return q.queryKey[0] === 'config' && last.startsWith('offers:')
    },
  })
}
