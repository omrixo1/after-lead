import { Navigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { MANAGERS } from '@/pages/settings/confirmation/confirmation-shared'
import { UpsellPointsSettingsSection } from '@/pages/settings/UpsellPointsSettingsSection'

/** Points & primes — OWNER / TENANT_ADMIN uniquement. */
export function SettingsConfirmationPointsPage() {
  const { user } = useAuth()
  const canManage = MANAGERS.has(user?.membershipRole ?? '')

  if (!canManage) {
    return <Navigate to="/app/settings/confirmation/horaires" replace />
  }

  return <UpsellPointsSettingsSection canManage={canManage} />
}
