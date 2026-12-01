import { useQuery } from '@tanstack/react-query'
import { canonicalGovernorate } from '@afterlead/shared'

import { queryKeys } from '@/lib/query-keys'
import { fetchCarrierAccounts, type CarrierAccount } from '@/lib/shipping-api'
import { useQueryScope } from '@/lib/use-query-scope'

/** carrierKey of « Mes propres livreurs » (in-house delivery, After Lead label). */
export const OWN_LIVREURS_KEY = 'internal'

type Translate = (key: 'livreur.own') => string

/** Livreurs an order can go to: active, and connected (or the sandbox / in-house ones). */
export function usableLivreurs(items: CarrierAccount[]): CarrierAccount[] {
  return items.filter(
    (a) => a.active && (a.hasCredentials || a.carrierKey === 'test' || a.carrierKey === OWN_LIVREURS_KEY),
  )
}

/** Display name: « Mes propres livreurs » is translated, connected ones keep the name of their account. */
export function livreurName(a: { carrierKey?: string | null; name?: string | null }, t: Translate): string {
  return a.carrierKey === OWN_LIVREURS_KEY ? t('livreur.own') : (a.name?.trim() ?? '')
}

/** The governorate (as the order has it) when this livreur does not deliver it; null when it does / unknown. */
export function livreurUncovered(a: Pick<CarrierAccount, 'coveredGovernorates'>, governorate: string | null | undefined): string | null {
  const covered = a.coveredGovernorates
  if (!covered || covered.length === 0) return null
  const canonical = canonicalGovernorate(governorate)
  if (!canonical) return null
  const set = new Set(covered.map((g) => canonicalGovernorate(g) ?? g))
  return set.has(canonical) ? null : canonical
}

/** The workspace's livreurs (shared cache with the orders page and the settings). */
export function useLivreursQuery(token: string | null) {
  const scope = useQueryScope()
  return useQuery({
    queryKey: scope ? queryKeys.config.settings(scope, 'carrierAccounts') : ['config', 'carrierAccounts', 'off'],
    queryFn: () => fetchCarrierAccounts(token!),
    enabled: Boolean(token && scope),
    staleTime: 60_000,
  })
}

/** Same check from the account list and an account id (the confirmation line only knows the id). */
export function livreurUncoveredFor(
  items: CarrierAccount[] | undefined,
  accountId: string | null | undefined,
  governorate: string | null | undefined,
): string | null {
  const account = items?.find((a) => a.id === accountId)
  return account ? livreurUncovered(account, governorate) : null
}
