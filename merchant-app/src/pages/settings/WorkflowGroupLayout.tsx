import { useLocation, useNavigate } from 'react-router-dom'

import { LayoutContentOutlet } from '@/components/layout/LayoutContentOutlet'
import { useI18n } from '@/lib/i18n'
import { WORKFLOW_HUB_TABS } from '@/lib/nav-config'
import { workflowHubTabId } from '@/pages/settings/settings-hub-tabs'
import { SettingsPageSkeleton } from '@/pages/settings/settings-page-skeleton'
import { SettingsHubPage } from '@/pages/settings/settings-ui'

/** Groupe « Workflow des commandes » : onglets URL sur les sous-pages. */
export function WorkflowGroupLayout() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const active = workflowHubTabId(pathname)

  return (
    <SettingsHubPage
      title={t('settings.nav.workflow')}
      subtitle={t('settings.workflowGroup.desc')}
      tabs={WORKFLOW_HUB_TABS.map((tab) => ({ id: tab.id, label: t(tab.label) }))}
      tabValue={active}
      onTabChange={(id) => {
        const tab = WORKFLOW_HUB_TABS.find((x) => x.id === id)
        if (tab) void navigate(tab.to)
      }}
    >
      <LayoutContentOutlet fade="settings" fallback={<SettingsPageSkeleton variant="form" withHeader={false} />} />
    </SettingsHubPage>
  )
}
