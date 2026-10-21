import { Activity, Building2, ClipboardCheck, GitBranch, Package, Store, Truck, User, UserRound, UsersRound } from 'lucide-react'
import { NavLink, Outlet, Navigate, useLocation } from 'react-router-dom'

import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { SettingsDirtyProvider } from '@/pages/settings/settings-ui'

const SECTIONS = [
  { path: 'profil', key: 'settings.nav.account', icon: User },
  { path: 'entreprise', key: 'settings.nav.company', icon: Building2 },
  { path: 'canaux', key: 'settings.nav.channels', icon: Store },
  { path: 'workflow', key: 'settings.nav.workflow', icon: GitBranch },
  { path: 'confirmation', key: 'settings.nav.confirmation', icon: ClipboardCheck },
  { path: 'inventaire', key: 'settings.nav.inventory', icon: Package },
  { path: 'livraison', key: 'settings.nav.shipping', icon: Truck },
] as const

const TEAM_SECTIONS = [
  { path: 'users', key: 'settings.nav.users', icon: UserRound },
  { path: 'teams', key: 'settings.nav.teams', icon: UsersRound },
  { path: 'presence', key: 'settings.nav.presence', icon: Activity },
] as const

export function SettingsLayout() {
  const { t } = useI18n()
  const location = useLocation()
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
            {t('settings.nav.label')}
          </p>
          <nav className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:gap-0.5 md:overflow-x-visible md:pb-0">
            {SECTIONS.map((section) => {
              const Icon = section.icon
              return (
                <NavLink
                  key={section.path}
                  to={`/app/settings/${section.path}`}
                  className={({ isActive }) =>
                    cn(
                      'relative flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 py-2 text-[14px] font-medium transition-colors md:shrink md:whitespace-normal',
                      'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
                      isActive &&
                        'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive ? (
                        <span
                          aria-hidden
                          className="absolute inset-y-1 start-0 w-0.5 rounded-full bg-primary"
                        />
                      ) : null}
                      <Icon className="size-4 shrink-0 opacity-90" strokeWidth={1.75} />
                      {t(section.key)}
                    </>
                  )}
                </NavLink>
              )
            })}
            <p className="mb-2 mt-5 hidden px-2.5 text-[11px] font-medium uppercase tracking-wide text-neutral-500 md:block">
              {t('settings.nav.usersTeamsGroup')}
            </p>
            {TEAM_SECTIONS.map((section) => {
              const TeamIcon = section.icon
              return (
              <NavLink
                key={section.path}
                to={`/app/settings/${section.path}`}
                className={({ isActive }) =>
                  cn(
                    'relative flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 py-2 text-[14px] font-medium transition-colors md:shrink md:whitespace-normal',
                    'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
                    isActive &&
                      'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span
                        aria-hidden
                        className="absolute inset-y-1 start-0 w-0.5 rounded-full bg-primary"
                      />
                    ) : null}
                    <TeamIcon className="size-4 shrink-0 opacity-90" strokeWidth={1.75} />
                    {t(section.key)}
                  </>
                )}
              </NavLink>
              )
            })}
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
