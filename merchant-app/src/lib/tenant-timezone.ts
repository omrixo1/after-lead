import { DEFAULT_DATE_RANGE_TZ } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { useConfirmationSettingsQuery } from '@/lib/config-queries'
import { useQueryScope } from '@/lib/use-query-scope'

/** Tenant call-hours timezone, default Africa/Tunis. */
export function useTenantTimeZone(): string {
  const { token } = useAuth()
  const scope = useQueryScope()
  const q = useConfirmationSettingsQuery(token, scope)
  const tz = q.data?.timezone?.trim()
  return tz || DEFAULT_DATE_RANGE_TZ
}
