import type { ReactNode } from 'react'
import { ShieldX } from 'lucide-react'
import { Link } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { useMyAccess } from '@/lib/use-my-access'

/**
 * Garde de route : sans la permission « Voir » du module, page 403 claire
 * au lieu de la page (le backend applique la même règle sur l’API).
 * `anyOf` : une seule permission parmi la liste suffit.
 */
export function PermissionGate({
  anyOf,
  children,
}: {
  anyOf: string[]
  children: ReactNode
}) {
  const { token, user } = useAuth()
  const { access, loaded, can } = useMyAccess(token)

  if (!loaded || !access || access.isAdmin) return <>{children}</>
  // Préparateur WMS : inventaire / wms.* sans équipe dédiée.
  if (
    user?.membershipRole === 'PREPARATEUR' &&
    anyOf.every(
      (k) =>
        k === 'inventory.view' ||
        k === 'inventory.adjust' ||
        k.startsWith('wms.'),
    )
  ) {
    return <>{children}</>
  }
  if (anyOf.some((key) => can(key))) return <>{children}</>
  // « Voir uniquement assignées » ouvre quand même la liste des commandes.
  if (anyOf.includes('orders.view') && access.viewAssignedOnly) return <>{children}</>
  if (anyOf.includes('confirmation.view') && access.permissions.includes('confirmation.view_assigned'))
    return <>{children}</>

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-6 text-center">
      <ShieldX className="size-10 text-neutral-400" strokeWidth={1.5} />
      <h1 className="text-lg font-semibold">Vous n’avez pas la permission d’accéder à cette page</h1>
      <p className="max-w-md text-sm text-neutral-500">
        Votre équipe ne donne pas accès à ce module. Demandez à un administrateur de vérifier vos
        permissions dans Réglages → Utilisateurs & Équipes.
      </p>
      <Link
        to="/app"
        className="mt-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        Retour à l’accueil
      </Link>
    </div>
  )
}
