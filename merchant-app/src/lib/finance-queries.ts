import { useQuery } from '@tanstack/react-query'

import { fetchFinanceCategories } from '@/lib/finance-api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'

export const FINANCE_CATEGORIES_STALE_MS = 30 * 60_000

export function useFinanceCategoriesQuery(token: string | null, scope: QueryScope | null) {
  return useQuery({
    queryKey: scope ? queryKeys.finance.categories(scope) : ['finance', 'categories', 'disabled'],
    queryFn: async () => {
      const cats = await fetchFinanceCategories(token!)
      return cats as Array<{ id: string; nameFr: string }>
    },
    enabled: Boolean(token && scope),
    staleTime: FINANCE_CATEGORIES_STALE_MS,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
}