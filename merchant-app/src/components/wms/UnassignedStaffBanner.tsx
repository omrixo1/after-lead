import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { UserX } from 'lucide-react'
import { Button } from '@afterlead/ui'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Banner } from '@/components/ui/banner'
import { bannerFingerprint, isBannerSnoozed, snoozeBanner, useBannerSnoozeVersion } from '@/lib/banner-snooze'
import { useI18n } from '@/lib/i18n'
import { fetchWmsUnassignedStaff } from '@/lib/inventory-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

const SHOWN_NAMES = 3
const ALERT_KEY = 'wms-unassigned-staff'

/**
 * Owner/admin notice: WMS staff with no assigned warehouse still reach every warehouse.
 * `inline` keeps card chrome (settings); strip elsewhere.
 */
export function UnassignedStaffBanner({ inline = false }: { inline?: boolean }) {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const snoozeVersion = useBannerSnoozeVersion()
  const allowed = canManageTeam(user)
  const query = useQuery({
    queryKey: scope ? queryKeys.wms.unassignedStaff(scope) : ['wms', 'unassignedStaff', 'disabled'],
    queryFn: () => fetchWmsUnassignedStaff(token!),
    enabled: Boolean(token && scope && allowed),
    staleTime: 5 * 60_000,
    retry: false,
  })
  const staff = query.data?.items ?? []
  const fingerprint = bannerFingerprint(staff.map((s) => s.userId))
  const snoozed = snoozeVersion >= 0 && isBannerSnoozed(ALERT_KEY, fingerprint)
  if (!allowed || staff.length === 0 || snoozed) return null

  const names = staff.slice(0, SHOWN_NAMES).map((s) => s.name?.trim() || s.email)
  const more = staff.length - names.length
  const list = more > 0 ? t('wms.unassigned.listMore', { names: names.join(', '), count: more }) : names.join(', ')

  return (
    <Banner
      tone="warning"
      icon={UserX}
      title={t(staff.length === 1 ? 'wms.unassigned.titleOne' : 'wms.unassigned.title', { count: staff.length })}
      description={t('wms.unassigned.body', { names: list })}
      dismissLabel={t('banner.dismiss')}
      onDismiss={() => snoozeBanner(ALERT_KEY, fingerprint)}
      actions={
        inline ? undefined : (
          <Button asChild type="button" variant="secondary" size="sm" className="h-7 rounded-full px-2.5">
            <Link to="/app/settings/users">{t('wms.unassigned.action')}</Link>
          </Button>
        )
      }
      className={inline ? undefined : 'rounded-none'}
    />
  )
}
