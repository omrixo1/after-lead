import { Navigate, useLocation } from 'react-router-dom'

import { CONFIRMATION_HASH_REDIRECT } from '@/pages/settings/confirmation/confirmation-shared'

/** `/app/settings/confirmation` (+ ancres legacy) → première sous-page / cible. */
export function ConfirmationLegacyRedirect() {
  const { hash } = useLocation()
  const key = hash.replace(/^#/, '').toLowerCase()
  const slug = (key && CONFIRMATION_HASH_REDIRECT[key]) || 'horaires'
  return <Navigate to={`/app/settings/confirmation/${slug}`} replace />
}
