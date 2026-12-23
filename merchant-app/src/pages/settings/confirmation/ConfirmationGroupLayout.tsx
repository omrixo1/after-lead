import { useLocation, useNavigate } from 'react-router-dom'
import { AnimatedTabs } from '@afterlead/ui'

import { LayoutContentOutlet } from '@/components/layout/LayoutContentOutlet'
import { useI18n } from '@/lib/i18n'
import { CONFIRMATION_HUB_TABS } from '@/lib/nav-config'
import { confirmationHubTabId } from '@/pages/settings/settings-hub-tabs'
import { SettingsPageSkeleton } from '@/pages/settings/settings-page-skeleton'
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

/** Groupe « Confirmation » : onglets URL sur les sous-pages. */
export function ConfirmationGroupLayout() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const active = confirmationHubTabId(pathname)

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title={t('settings.nav.confirmation')}
        tip={t('settings.confirmationGroup.desc')}
      />
      <AnimatedTabs
        variant="underline"
        ariaLabel={t('settings.nav.confirmation')}
        className="mb-6"
        items={CONFIRMATION_HUB_TABS.map((tab) => ({ id: tab.id, label: t(tab.label) }))}
        value={active}
        onChange={(id) => {
          const tab = CONFIRMATION_HUB_TABS.find((x) => x.id === id)
          if (tab) void navigate(tab.to)
        }}
      />
      <LayoutContentOutlet fade="settings" fallback={<SettingsPageSkeleton variant="form" withHeader={false} />} />
    </div>
  )
}
