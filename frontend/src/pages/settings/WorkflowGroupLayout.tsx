import { NavLink, Outlet } from 'react-router-dom'

import { cn } from '@/lib/utils'
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

const TABS = [
  { to: '/app/settings/workflow', label: 'Étapes', end: true },
  { to: '/app/settings/workflow/regles-stock', label: 'Règles de stock', end: false },
  { to: '/app/settings/workflow/transporteurs', label: 'Étapes transporteurs', end: false },
  { to: '/app/settings/workflow/creation', label: 'Création de commande', end: false },
] as const

/** Groupe « Workflow des commandes » : Étapes · Règles de stock · Transporteurs · Création. */
export function WorkflowGroupLayout() {
  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title="Workflow des commandes"
        description="Les étapes affichées dans Commandes, ce que chaque étape fait au stock, la correspondance avec les transporteurs et les défauts de création."
      />
      <div
        role="tablist"
        aria-label="Workflow des commandes"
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
            {tab.label}
          </NavLink>
        ))}
      </div>
      <Outlet />
    </div>
  )
}
