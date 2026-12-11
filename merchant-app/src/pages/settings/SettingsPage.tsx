import type { ComponentType } from 'react'
import {
  Building2,
  ClipboardCheck,
  GitBranch,
  Package,
  ScrollText,
  Sparkles,
  Store,
  Truck,
  User,
  UsersRound,
} from 'lucide-react'
import { NavLink, Outlet, Navigate, useLocation } from 'react-router-dom'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { PAGE_SCROLL_PAD } from '@/lib/page-layout'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import { SettingsDirtyProvider } from '@/pages/settings/settings-ui'

type SettingsIcon = ComponentType<{ className?: string; strokeWidth?: number }>

function ReadOnlyBadge() {
  const { t } = useI18n()
  return (
    <span className="ms-auto rounded bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
      {t('settings.nav.readOnly')}
    </span>
  )
}

function SettingsNavItem({
  to,
  labelKey,
  icon: Icon,
  forceActive = false,
  readOnly = false,
  end = false,
}: {
  to: string
  labelKey: MessageKey
  icon: SettingsIcon
  forceActive?: boolean
  readOnly?: boolean
  end?: boolean
}) {
  const { t } = useI18n()
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'relative flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 py-2 text-body-md transition-colors md:shrink md:whitespace-normal',
          'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
          (isActive || forceActive) &&
            'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive || forceActive ? (
            <span aria-hidden className="absolute inset-y-1 start-0 w-0.5 rounded-full bg-primary" />
          ) : null}
          <Icon className="size-4 shrink-0 opacity-90" strokeWidth={1.75} />
          <span className="min-w-0 flex-1 truncate">{t(labelKey)}</span>
          {readOnly ? <ReadOnlyBadge /> : null}
        </>
      )}
    </NavLink>
  )
}

/** Réglages: 10 destinations (tabs live inside each page). */
export function SettingsLayout() {
  const { t } = useI18n()
  const { user, token } = useAuth()
  const location = useLocation()
  const { access, can } = useMyAccess(token)
  const isAdmin = Boolean(access?.isAdmin) || canManageApps(user)

  const canWorkspace = isAdmin || can('settings.manage')
  const canWorkflow = isAdmin || can('orders.settings')
  const canConfirmation = isAdmin || can('confirmation.settings')
  const canInventory = isAdmin || can('inventory.view') || can('products.settings')
  const canDelivery = isAdmin || can('delivery.view')
  const canDeliveryEdit = isAdmin || can('delivery.manage')
  const canActivity = isAdmin || can('activity.view') || Boolean(user)
  const canActivityEdit = isAdmin
  const canUsers = isAdmin || can('users.manage')

  if (location.pathname === '/app/settings' || location.pathname === '/app/settings/') {
    return <Navigate to="/app/settings/compte" replace />
  }

  const path = location.pathname

  return (
    <SettingsDirtyProvider>
      <div className="flex h-full min-h-0 flex-col overflow-hidden md:flex-row">
        <aside
          className={cn(
            'w-full shrink-0 border-b border-surface-border bg-surface-2 p-3',
            'md:sticky md:top-0 md:h-full md:w-[220px] md:overflow-y-auto md:border-b-0 md:border-r md:p-4 md:py-5 md:ps-4 md:pe-2',
          )}
        >
          <p className="mb-2 hidden px-2.5 text-body-xs uppercase tracking-wide text-neutral-500 md:block">
            {t('nav.settings')}
          </p>
          <nav className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:gap-0.5 md:overflow-x-visible md:pb-0">
            <SettingsNavItem
              to="/app/settings/compte"
              labelKey="settings.nav.accountHub"
              icon={User}
              forceActive={['/app/settings/profil', '/app/settings/apparence', '/app/settings/notifications', '/app/settings/securite'].some((p) => path.startsWith(p))}
            />

            {canWorkspace ? (
              <>
                <SettingsNavItem
                  to="/app/settings/entreprise"
                  labelKey="settings.nav.company"
                  icon={Building2}
                  forceActive={path.startsWith('/app/settings/modules')}
                />
                <SettingsNavItem
                  to="/app/settings/marques"
                  labelKey="settings.nav.brands"
                  icon={Store}
                  forceActive={
                    path.startsWith('/app/settings/canaux') ||
                    path.startsWith('/app/settings/integrations') ||
                    path.startsWith('/app/products/stock-sync')
                  }
                />
              </>
            ) : null}

            {canUsers ? (
              <SettingsNavItem
                to="/app/settings/equipe"
                labelKey="settings.nav.usersTeamsGroup"
                icon={UsersRound}
                forceActive={
                  path.startsWith('/app/settings/users') ||
                  path.startsWith('/app/settings/teams') ||
                  path.startsWith('/app/settings/presence')
                }
              />
            ) : null}

            {canWorkflow ? (
              <SettingsNavItem to="/app/settings/workflow" labelKey="settings.nav.workflow" icon={GitBranch} />
            ) : null}

            {canConfirmation ? (
              <SettingsNavItem
                to="/app/settings/confirmation"
                labelKey="settings.nav.confirmation"
                icon={ClipboardCheck}
              />
            ) : null}

            {canInventory ? (
              <SettingsNavItem
                to="/app/settings/inventaire"
                labelKey="settings.nav.stockHub"
                icon={Package}
                forceActive={path.startsWith('/app/wms/structure') || path.startsWith('/app/wms/layout')}
              />
            ) : null}

            {canDelivery ? (
              <SettingsNavItem
                to="/app/settings/livraison"
                labelKey="settings.nav.shipping"
                icon={Truck}
                readOnly={!canDeliveryEdit}
              />
            ) : null}

            {canUsers ? (
              <SettingsNavItem
                to="/app/settings/assistant-ia"
                labelKey="settings.nav.aiAccess"
                icon={Sparkles}
              />
            ) : null}

            {canActivity ? (
              <SettingsNavItem
                to="/app/settings/activite"
                labelKey="settings.nav.activity"
                icon={ScrollText}
                readOnly={!canActivityEdit}
              />
            ) : null}
          </nav>
        </aside>
        <div data-page-scroll="" className={cn('min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden', PAGE_SCROLL_PAD)}>
          <div className="mx-auto w-full max-w-[1600px]">
            <Outlet />
          </div>
        </div>
      </div>
    </SettingsDirtyProvider>
  )
}
