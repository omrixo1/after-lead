import { useQuery, type QueryClient } from '@tanstack/react-query'

import { listCodSources, type ShopifyStore } from '@/lib/shopify-api'
import {
  sessionCacheClearNamespace,
  sessionCacheGet,
  sessionCacheSet,
} from '@/lib/session-data-cache'

const NS = 'cod-sources'
const CACHE_KEY = 'list'

/** Référence stable — évite `data ?? []` dans les deps d’effets (boucle setPageHeaderEnd). */
export const EMPTY_COD_SOURCES: ShopifyStore[] = []

/** Shopify + vitrines natives — sélecteurs boutique (Confirmation, Pack & Pick, etc.). */
export const COD_SOURCES_STALE_MS = 2 * 60 * 1000

/** Valeur radio Radix pour « toutes les boutiques » (`shopDomain === null`). */
export const BOUTIQUE_SHOP_ALL = '__erp_boutique_all__' as const

export function boutiqueShopRadioValue(domain: string | null | undefined): string {
  return domain ?? BOUTIQUE_SHOP_ALL
}

export function boutiqueShopFromRadioValue(value: string): string | null {
  return value === BOUTIQUE_SHOP_ALL ? null : value
}

export function boutiqueShopDisplayLabel(
  domain: string | null | undefined,
  list: ShopifyStore[],
): string {
  if (!domain) return 'Tout'
  const row = list.find((s) => s.shopDomain === domain)
  return row?.storeName?.trim() || domain.split('.')[0]
}

export function boutiqueShopCacheKey(domain: string | null | undefined): string {
  return domain ?? BOUTIQUE_SHOP_ALL
}

export function codSourcesQueryKey(tenantId?: string) {
  return ['cod-sources', tenantId?.trim() ?? ''] as const
}

export function getCodSourcesSessionCache(): ShopifyStore[] | null {
  return sessionCacheGet<ShopifyStore[]>(NS, CACHE_KEY)
}

export function setCodSourcesSessionCache(rows: ShopifyStore[]): void {
  sessionCacheSet(
    NS,
    CACHE_KEY,
    rows.map((s) => ({ ...s })),
  )
}

export function invalidateCodSourcesSessionCache(): void {
  sessionCacheClearNamespace(NS)
}

export async function fetchCodSources(
  token: string,
  tenantId?: string | null,
): Promise<ShopifyStore[]> {
  const rows = await listCodSources(token, tenantId ?? undefined)
  setCodSourcesSessionCache(rows)
  return rows
}

export function useCodSources(token: string | null | undefined, tenantId?: string | null) {
  const tid = tenantId?.trim() ?? ''
  return useQuery({
    queryKey: codSourcesQueryKey(tid),
    queryFn: () => fetchCodSources(token!, tid || undefined),
    enabled: Boolean(token),
    staleTime: COD_SOURCES_STALE_MS,
    placeholderData: () => getCodSourcesSessionCache() ?? undefined,
    refetchOnWindowFocus: false,
  })
}

export function resolveBoutiqueShopDomain(
  rows: ShopifyStore[],
  prev: string | null | undefined,
  preferDomain?: string | null,
): string | null {
  const prefer = preferDomain?.trim()
  if (prefer && rows.some((s) => s.shopDomain === prefer)) return prefer
  if (prev && rows.some((s) => s.shopDomain === prev)) return prev
  return rows.length === 1 ? rows[0]!.shopDomain : null
}

export function invalidateCodSourcesQuery(queryClient: QueryClient, tenantId?: string | null) {
  invalidateCodSourcesSessionCache()
  const tid = tenantId?.trim() ?? ''
  return queryClient.invalidateQueries({ queryKey: codSourcesQueryKey(tid) })
}

/** Après connexion boutique, création vitrine, etc. */
export function invalidateBoutiqueSelectorCaches(
  queryClient?: QueryClient,
  tenantId?: string | null,
) {
  invalidateCodSourcesSessionCache()
  if (queryClient) {
    void invalidateCodSourcesQuery(queryClient, tenantId)
  }
}
