import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/auth/auth-context'
import { useBoutiquesQuery } from '@/lib/config-queries'
import {
  fetchPreferences,
  patchPreferences,
  userPreferencesQueryKey,
  USER_PREFERENCES_STALE_MS,
} from '@/lib/me-api'
import { useQueryScope } from '@/lib/use-query-scope'

/** Global marque filter: `null` = « Toutes les marques ». Persisted on UserPreference. */
export function useBrandFilter() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const boutiquesQ = useBoutiquesQuery(token, scope)
  const prefsQ = useQuery({
    queryKey: userPreferencesQueryKey,
    queryFn: () => fetchPreferences(token!),
    enabled: Boolean(token),
    staleTime: USER_PREFERENCES_STALE_MS,
  })

  const boutiques = boutiquesQ.data?.items ?? []
  const rawId = prefsQ.data?.selectedBoutiqueId ?? null
  const boutiqueId = rawId && boutiques.some((b) => b.id === rawId) ? rawId : null
  const boutique = boutiques.find((b) => b.id === boutiqueId) ?? null

  const setMutation = useMutation({
    mutationFn: (id: string | null) =>
      patchPreferences(token!, { selectedBoutiqueId: id }),
    onSuccess: (next) => {
      qc.setQueryData(userPreferencesQueryKey, next)
      // Invalidate brand-scoped lists (orders / products / stock / finance / analytics).
      void qc.invalidateQueries({ queryKey: ['orders'] })
      void qc.invalidateQueries({ queryKey: ['products'] })
      void qc.invalidateQueries({ queryKey: ['inventory'] })
      void qc.invalidateQueries({ queryKey: ['finance'] })
      void qc.invalidateQueries({ queryKey: ['reports'] })
      void qc.invalidateQueries({ queryKey: ['dashboard'] })
      void qc.invalidateQueries({ queryKey: ['confirmation'] })
    },
  })

  return {
    boutiqueId,
    boutique,
    boutiques,
    loading: boutiquesQ.isLoading || prefsQ.isLoading,
    /** Hide switcher when the tenant only has one marque. */
    showSwitcher: boutiques.length > 1,
    select: (id: string | null) => setMutation.mutate(id),
    selecting: setMutation.isPending,
  }
}
