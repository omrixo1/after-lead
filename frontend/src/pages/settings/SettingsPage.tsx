import { useRef, type ComponentType } from 'react'
import { Bell, Building2, ClipboardCheck, GitBranch, Package, Palette, ShieldCheck, Store, Truck, User, UsersRound } from 'lucide-react'
import { NavLink, Outlet, Navigate, useLocation } from 'react-router-dom'

import { NavTreeGroup, NavTreeLink } from '@/components/layout/nav-tree'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { SettingsDirtyProvider } from '@/pages/settings/settings-ui'

/** Groupe « Personnel » : compte et préférences de l’utilisateur connecté. */
const SECTIONS_PERSONAL = [
  { path: 'profil', key: 'settings.nav.account', icon: User },
  { path: 'apparence', key: 'settings.nav.appearance', icon: Palette },
  { path: 'notifications', key: 'settings.nav.notifications', icon: Bell },
  { path: 'securite', key: 'settings.nav.security', icon: ShieldCheck },
] as const

/** Groupe « Espace de travail » : réglages partagés du tenant. */
const SECTIONS_WORKSPACE = [
  { path: 'entreprise', key: 'settings.nav.company', icon: Building2 },
  { path: 'canaux', key: 'settings.nav.channels', icon: Store },
] as const

const WORKFLOW_CHILDREN = [
  { path: 'workflow', key: 'settings.workflowGroup.tab.stages', end: true },
  { path: 'workflow/regles-stock', key: 'settings.workflowGroup.tab.stockRules', end: false },
  { path: 'workflow/transporteurs', key: 'settings.workflowGroup.tab.carrierStages', end: false },
  { path: 'workflow/creation', key: 'settings.workflowGroup.tab.orderCreation', end: false },
] as const

const SECTIONS_BOTTOM = [
  { path: 'confirmation', key: 'settings.nav.confirmation', icon: ClipboardCheck },
  { path: 'inventaire', key: 'settings.nav.inventory', icon: Package },
  { path: 'livraison', key: 'settings.nav.shipping', icon: Truck },
] as const

const TEAM_CHILDREN = [
  { path: 'users', key: 'settings.nav.users', end: true },
  { path: 'teams', key: 'settings.nav.teams', end: false },
  { path: 'presence', key: 'settings.nav.presence', end: false },
] as const

const childLinkClass =
  'flex items-center gap-2 rounded-[8px] px-3 py-[6px] text-[14px] font-normal leading-[20px] text-neutral-600 transition-colors duration-100 dark:text-neutral-300'
const childPillClass =
  'bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50'
const childHoverPillClass =
  'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50'

function SettingsNavItem({
  to,
  labelKey,
  icon: Icon,
  forceActive = false,
}: {
  to: string
  labelKey: MessageKey
  icon: ComponentType<{ className?: string; strokeWidth?: number }>
  forceActive?: boolean
}) {
  const { t } = useI18n()
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'relative flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 py-2 text-[14px] font-medium transition-colors md:shrink md:whitespace-normal',
          'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
          (isActive || forceActive) &&
            'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive || forceActive ? (
            <span
              aria-hidden
              className="absolute inset-y-1 start-0 w-0.5 rounded-full bg-primary"
            />
          ) : null}
          <Icon className="size-4 shrink-0 opacity-90" strokeWidth={1.75} />
          {t(labelKey)}
        </>
      )}
    </NavLink>
  )
}

export function SettingsLayout() {
  const { t } = useI18n()
  const location = useLocation()
  const workflowAnchorRef = useRef<HTMLDivElement | null>(null)
  const teamAnchorRef = useRef<HTMLDivElement | null>(null)
  const workflowActive = location.pathname.startsWith('/app/settings/workflow')
  const teamActive = TEAM_CHILDREN.some((child) =>
    location.pathname.startsWith(`/app/settings/${child.path}`),
  )
  if (location.pathname === '/app/settings' || location.pathname === '/app/settings/') {
    return <Navigate to="/app/settings/profil" replace />
  }
  return (
    <SettingsDirtyProvider>
      <div className="flex h-full min-h-0 flex-col md:flex-row">
        <aside
          className={cn(
            'w-full shrink-0 border-b border-neutral-200 bg-white p-3',
            'dark:border-neutral-700 dark:bg-neutral-900',
            'md:sticky md:top-0 md:h-full md:w-[220px] md:overflow-y-auto md:border-b-0 md:border-r md:p-4 md:py-5 md:ps-4 md:pe-3',
          )}
        >
          <p className="mb-2 hidden px-2.5 text-[11px] font-medium uppercase tracking-wide text-neutral-500 md:block">
            {t('settings.nav.groupPersonal')}
          </p>
          <nav className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:gap-0.5 md:overflow-x-visible md:pb-0">
            {SECTIONS_PERSONAL.map((section) => (
              <SettingsNavItem
                key={section.path}
                to={`/app/settings/${section.path}`}
                labelKey={section.key}
                icon={section.icon}
              />
            ))}

            <p className="mb-2 mt-4 hidden px-2.5 text-[11px] font-medium uppercase tracking-wide text-neutral-500 md:block">
              {t('settings.nav.groupWorkspace')}
            </p>
            {SECTIONS_WORKSPACE.map((section) => (
              <SettingsNavItem
                key={section.path}
                to={`/app/settings/${section.path}`}
                labelKey={section.key}
                icon={section.icon}
              />
            ))}

            {/* Workflow des commandes : parent + sous-navigation en arbre */}
            <div className="contents md:block">
              <div ref={workflowAnchorRef}>
                <SettingsNavItem
                  to="/app/settings/workflow"
                  labelKey="settings.nav.workflow"
                  icon={GitBranch}
                />
              </div>
              <span className="contents md:hidden">
                {WORKFLOW_CHILDREN.map((child) => (
                  <SettingsNavItem
                    key={child.path}
                    to={`/app/settings/${child.path}`}
                    labelKey={child.key}
                    icon={GitBranch}
                  />
                ))}
              </span>
              {workflowActive ? (
                <NavTreeGroup
                  anchorRef={workflowAnchorRef}
                  svgClassName="text-neutral-300 dark:text-neutral-600"
                  className="hidden flex-col gap-[2px] ps-[34px] md:flex"
                >
                  {WORKFLOW_CHILDREN.map((child) => (
                    <NavTreeLink
                      key={child.path}
                      to={`/app/settings/${child.path}`}
                      end={child.end}
                      className={childLinkClass}
                      activeClassName={childPillClass}
                      hoverClassName={childHoverPillClass}
                    >
                      {t(child.key)}
                    </NavTreeLink>
                  ))}
                </NavTreeGroup>
              ) : null}
            </div>

            {SECTIONS_BOTTOM.map((section) => (
              <SettingsNavItem
                key={section.path}
                to={`/app/settings/${section.path}`}
                labelKey={section.key}
                icon={section.icon}
              />
            ))}

            {/* Utilisateurs & équipes : parent + sous-navigation en arbre */}
            <div className="contents md:block md:mt-4">
              <div ref={teamAnchorRef}>
                <SettingsNavItem
                  to="/app/settings/users"
                  labelKey="settings.nav.usersTeamsGroup"
                  icon={UsersRound}
                  forceActive={teamActive}
                />
              </div>
              <span className="contents md:hidden">
                {TEAM_CHILDREN.map((child) => (
                  <SettingsNavItem
                    key={child.path}
                    to={`/app/settings/${child.path}`}
                    labelKey={child.key}
                    icon={UsersRound}
                  />
                ))}
              </span>
              {teamActive ? (
                <NavTreeGroup
                  anchorRef={teamAnchorRef}
                  svgClassName="text-neutral-300 dark:text-neutral-600"
                  className="hidden flex-col gap-[2px] ps-[34px] md:flex"
                >
                  {TEAM_CHILDREN.map((child) => (
                    <NavTreeLink
                      key={child.path}
                      to={`/app/settings/${child.path}`}
                      end={child.end}
                      className={childLinkClass}
                      activeClassName={childPillClass}
                      hoverClassName={childHoverPillClass}
                    >
                      {t(child.key)}
                    </NavTreeLink>
                  ))}
                </NavTreeGroup>
              ) : null}
            </div>
          </nav>
        </aside>
        <div className="min-h-0 min-w-0 flex-1 overflow-auto">
          <div className="px-4 py-5 md:px-6 md:py-6 lg:px-8">
            <div className="mx-auto w-full max-w-[1600px]">
              <Outlet />
            </div>
          </div>
        </div>
      </div>
    </SettingsDirtyProvider>
  )
}
