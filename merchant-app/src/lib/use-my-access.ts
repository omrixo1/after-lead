import { useEffect, useState } from 'react'

import { fetchMyAccess, type MyAccess } from '@/lib/team-api'

/**
 * Accès effectif du membre courant (permissions d’équipe + étapes).
 * En cas d’erreur réseau, `access` reste null → l’UI ne masque rien
 * (le backend reste la source d’autorité et renverra 403 si besoin).
 */
export function useMyAccess(token: string | null) {
  const [access, setAccess] = useState<MyAccess | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void fetchMyAccess(token)
      .then((res) => {
        if (!cancelled) setAccess(res)
      })
      .catch(() => {
        if (!cancelled) setAccess(null)
      })
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  /** Admin (ou accès indisponible) : tout est permis. */
  const can = (permission: string) => {
    if (!access || access.isAdmin) return true
    return access.permissions.includes(permission)
  }

  const canSeeOrders = () => can('orders.view') || Boolean(access?.viewAssignedOnly)

  return { access, loaded, can, canSeeOrders }
}
