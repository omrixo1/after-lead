import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n } from '@/lib/i18n'
import { useQueryScope } from '@/lib/use-query-scope'
import { NamingRuleInline } from '@/pages/wms/structure/NamingRuleEditor'
import { SettingsPageSkeleton, SettingsReadonlyBanner, SettingsSection, sx } from '@/pages/settings/settings-ui'

const linkButtonClass =
  'inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-[13px] font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800'

/** Inventory & WMS → Location codes: naming rule, tokens and live example (WMS only). */
export function SettingsLocationCodesPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const scope = useQueryScope()
  const canManage = canManageApps(user)
  const settings = useInventorySettingsQuery(token, scope)

  if (settings.isLoading) return <SettingsPageSkeleton variant="form" withHeader={false} sections={1} />

  return (
    <>
      {!canManage ? <SettingsReadonlyBanner /> : null}
      <SettingsSection title={t('wms.structure.rule.title')} description={t('wms.structure.settings.ruleDescription')}>
        {settings.data?.wmsEnabled ? (
          <NamingRuleInline canEdit={canManage} />
        ) : (
          <div className="space-y-3">
            <p className={sx.help}>{t('settings.inv.codes.wmsOff')}</p>
            <Link to="/app/settings/inventaire/entrepot" className={linkButtonClass}>
              {t('settings.inv.codes.openWms')}
              <ArrowRight className="size-4 rtl:-scale-x-100" />
            </Link>
          </div>
        )}
      </SettingsSection>
    </>
  )
}
