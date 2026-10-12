import { NavLink, Outlet, Navigate, useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const SECTIONS = [
  { path: 'profil', key: 'settings.nav.account' },
  { path: 'equipe', key: 'nav.admins' },
] as const

export function SettingsLayout() {
  const { t } = useI18n()
  const location = useLocation()
  if (location.pathname === '/app/settings' || location.pathname === '/app/settings/') {
    return <Navigate to="/app/settings/profil" replace />
  }
  return (
    <div className="flex h-full min-h-0 flex-col md:flex-row">
      <aside className="w-full shrink-0 border-b border-border p-4 md:w-56 md:border-b-0 md:border-r">
        <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {t('settings.nav.label')}
        </p>
        <nav className="flex flex-col gap-0.5">
          {SECTIONS.map((section) => (
            <NavLink
              key={section.path}
              to={`/app/settings/${section.path}`}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground',
                  isActive && 'bg-muted font-medium text-foreground',
                )
              }
            >
              {t(section.key)}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
        <Outlet />
      </div>
    </div>
  )
}

export function SettingsProfilePage() {
  const { t } = useI18n()
  const { user } = useAuth()
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t('settings.nav.account')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('settings.hint.profile')}</p>
      </div>
      <dl className="space-y-3 rounded-xl border border-border p-4 text-sm">
        <div>
          <dt className="text-muted-foreground">{t('settings.name')}</dt>
          <dd className="font-medium">{user?.fullName || '—'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t('settings.email')}</dt>
          <dd className="font-medium">{user?.email || '—'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t('settings.status')}</dt>
          <dd className="font-medium">{user?.status || '—'}</dd>
        </div>
      </dl>
    </div>
  )
}

/** Placeholder — Phase 3 brancherá la gestion d’équipe. */
export function SettingsTeamPage() {
  const { t } = useI18n()
  return (
    <div className="mx-auto max-w-lg space-y-2">
      <h1 className="text-xl font-semibold tracking-tight">{t('nav.admins')}</h1>
      <p className="text-sm text-muted-foreground">{t('team.lead')}</p>
    </div>
  )
}
