import { Badge } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n } from '@/lib/i18n'
import { useQueryScope } from '@/lib/use-query-scope'

/** Entrepôt header chip when reservationMode is PARCEL_ONLY. */
export function ParcelModeChip() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const invQ = useInventorySettingsQuery(token, scope)
  if (invQ.data?.reservationMode !== 'PARCEL_ONLY') return null
  return <Badge variant="info">{t('parcelMode.chip')}</Badge>
}
