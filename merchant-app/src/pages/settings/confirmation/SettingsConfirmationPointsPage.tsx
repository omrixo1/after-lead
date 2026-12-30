import { Navigate } from 'react-router-dom'

import { hasUiPermission } from '@/auth/access'
import { UpsellPointsSettingsSection } from '@/pages/settings/UpsellPointsSettingsSection'

/** Points & primes — gated by settings.confirmation. */
export function SettingsConfirmationPointsPage() {
  const canManage = hasUiPermission('settings.confirmation')

  if (!canManage) {
    return <Navigate to="/app/settings/confirmation/horaires" replace />
  }

  return <UpsellPointsSettingsSection canManage={canManage} />
}
