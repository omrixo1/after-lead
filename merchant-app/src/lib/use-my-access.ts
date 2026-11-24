import { useQuery } from '@tanstack/react-query'

import { CONFIG_GC_MS } from '@/lib/config-queries'
import { queryKeys } from '@/lib/query-keys'
import { fetchMyAccess } from '@/lib/team-api'
import { useQueryScope } from '@/lib/use-query-scope'

export const MY_ACCESS_STALE_MS = 5 * 60_000

/**
 * Accès effectif du membre courant (permissions d’équipe + étapes).
 * Une seule requête partagée par session (cache TanStack, 5 min) pour tous les composants.
 * En cas d’erreur réseau, `access` reste null → l’UI ne masque rien
 * (le backend reste la source d’autorité et renverra 403 si besoin).
 */
export function useMyAccess(token: string | null) {
  const scope = useQueryScope()
  const q = useQuery({
    queryKey: scope ? queryKeys.config.permissions(scope) : ['config', 'permissions', 'disabled'],
    queryFn: () => fetchMyAccess(token!),
    enabled: Boolean(token && scope),
    staleTime: MY_ACCESS_STALE_MS,
    gcTime: CONFIG_GC_MS,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  })
  const access = q.data ?? null
  const loaded = !q.isPending

  /** Admin (ou accès indisponible) : tout est permis. */
  const can = (permission: string) => {
    if (!access || access.isAdmin) return true
    return access.permissions.includes(permission)
  }

  const canSeeOrders = () => can('orders.view') || Boolean(access?.viewAssignedOnly)

  return { access, loaded, can, canSeeOrders }
}
