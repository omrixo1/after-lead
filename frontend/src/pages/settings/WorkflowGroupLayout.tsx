import { NavLink, Outlet } from 'react-router-dom'

import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

const TABS: Array<{ to: string; key: MessageKey; end: boolean }> = [
  { to: '/app/settings/workflow', key: 'settings.workflowGroup.tab.stages', end: true },
  { to: '/app/settings/workflow/regles-stock', key: 'settings.workflowGroup.tab.stockRules', end: false },
  { to: '/app/settings/workflow/transporteurs', key: 'settings.workflowGroup.tab.carrierStages', end: false },
  { to: '/app/settings/workflow/creation', key: 'settings.workflowGroup.tab.orderCreation', end: false },
]

/** Groupe « Workflow des commandes » : Étapes · Règles de stock · Transporteurs · Création. */
export function WorkflowGroupLayout() {
  const { t } = useI18n()
  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title={t('settings.nav.workflow')}
        description={t('settings.workflowGroup.desc')}
      />
      <div
        role="tablist"
        aria-label={t('settings.nav.workflow')}
        className="mb-6 flex gap-1 overflow-x-auto border-b border-neutral-200 dark:border-neutral-700"
      >
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            role="tab"
            className={({ isActive }) =>
              cn(
                '-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-[13.5px] font-medium transition-colors',
                isActive
                  ? 'border-primary text-neutral-900 dark:text-neutral-50'
                  : 'border-transparent text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-100',
              )
            }
          >
            {t(tab.key)}
          </NavLink>
        ))}
      </div>
      <Outlet />
    </div>
  )
}
