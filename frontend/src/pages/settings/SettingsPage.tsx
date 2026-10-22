import { useRef, type ComponentType, type RefObject } from 'react'
import {
  Bell,
  Building2,
  ChevronDown,
  ClipboardCheck,
  GitBranch,
  Package,
  Palette,
  ShieldCheck,
  Store,
  Truck,
  User,
  UsersRound,
} from 'lucide-react'
import { NavLink, Outlet, Navigate, useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { NavTreeCollapse, NavTreeGroup, NavTreeLink } from '@/components/layout/nav-tree'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useNavGroups, type NavGroupId } from '@/lib/nav-groups'
import { cn } from '@/lib/utils'
import { SettingsDirtyProvider } from '@/pages/settings/settings-ui'

/** Groupe « Personnel » : compte et préférences de l’utilisateur connecté. */
const SECTIONS_PERSONAL = [
  { path: 'profil', key: 'settings.nav.account', icon: User },
  { path: 'apparence', key: 'settings.nav.appearance', icon: Palette },
  { path: 'notifications', key: 'settings.nav.notifications', icon: Bell },
  { path: 'securite', key: 'settings.nav.security', icon: ShieldCheck },
] as const

const CHANNELS_CHILDREN = [
  { path: 'canaux', key: 'settings.channelsGroup.tab.shops', end: true },
  { path: 'canaux/canaux-vente', key: 'settings.channelsGroup.tab.salesChannels', end: false },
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

type SettingsIcon = ComponentType<{ className?: string; strokeWidth?: number }>

function SettingsNavItem({
  to,
  labelKey,
  icon: Icon,
  forceActive = false,
}: {
  to: string
  labelKey: MessageKey
  icon: SettingsIcon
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

/**
 * Groupe dépliable de la nav Réglages (Canaux, Workflow, Utilisateurs &
 * équipes) : le chevron — ou le libellé — replie/déplie sans naviguer ;
 * les sous-options sont de vrais liens. Défaut : ouvert. Le groupe qui
 * contient la page active reste toujours déplié. En mobile (nav
 * horizontale), le groupe reste affiché à plat comme avant.
 */
function SettingsNavGroup({
  id,
  labelKey,
  icon: Icon,
  anchorRef,
  children,
}: {
  id: NavGroupId
  labelKey: MessageKey
  icon: SettingsIcon
  anchorRef: RefObject<HTMLDivElement | null>
  children: ReadonlyArray<{ path: string; key: MessageKey; end: boolean }>
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const location = useLocation()
  const { isOpen, toggle } = useNavGroups(token)
  const containsActive = children.some((child) =>
    location.pathname.startsWith(`/app/settings/${child.path}`),
  )
  const open = isOpen(id) || containsActive
  return (
    <div className="contents md:block">
      <div ref={anchorRef}>
        <Button
          variant="ghost"
          aria-expanded={open}
          onClick={() => toggle(id)}
          className={cn(
            'relative flex h-auto w-auto shrink-0 items-center justify-start gap-2.5 whitespace-nowrap rounded-md px-2.5 py-2 text-[14px] font-medium text-neutral-700 transition-colors hover:bg-neutral-100 active:scale-100 md:w-full md:shrink md:whitespace-normal dark:text-neutral-300 dark:hover:bg-neutral-800',
            containsActive &&
              'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50',
          )}
        >
          {containsActive ? (
            <span
              aria-hidden
              className="absolute inset-y-1 start-0 w-0.5 rounded-full bg-primary"
            />
          ) : null}
          <Icon className="size-4 shrink-0 opacity-90" strokeWidth={1.75} />
          {t(labelKey)}
          <ChevronDown
            aria-hidden
            className={cn(
              'ms-auto hidden size-4 shrink-0 opacity-60 transition-transform duration-[180ms] md:block',
              open ? 'rotate-0' : '-rotate-90 rtl:rotate-90',
            )}
          />
        </Button>
      </div>
      <span className="contents md:hidden">
        {children.map((child) => (
          <SettingsNavItem
            key={child.path}
            to={`/app/settings/${child.path}`}
            labelKey={child.key}
            icon={Icon}
          />
        ))}
      </span>
      <div className="hidden md:block">
        <NavTreeCollapse open={open}>
          <NavTreeGroup
            anchorRef={anchorRef}
            svgClassName="text-neutral-300 dark:text-neutral-600"
            className="flex flex-col gap-[2px] ps-[34px]"
          >
            {children.map((child) => (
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
        </NavTreeCollapse>
      </div>
    </div>
  )
}

export function SettingsLayout() {
  const { t } = useI18n()
  const location = useLocation()
  const channelsAnchorRef = useRef<HTMLDivElement | null>(null)
  const workflowAnchorRef = useRef<HTMLDivElement | null>(null)
  const teamAnchorRef = useRef<HTMLDivElement | null>(null)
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
            <SettingsNavItem
              to="/app/settings/entreprise"
              labelKey="settings.nav.company"
              icon={Building2}
            />

            {/* Canaux : Boutiques · Canaux de vente */}
            <SettingsNavGroup
              id="settings.channels"
              labelKey="settings.nav.channels"
              icon={Store}
              anchorRef={channelsAnchorRef}
              children={CHANNELS_CHILDREN}
            />

            {/* Workflow des commandes */}
            <SettingsNavGroup
              id="settings.workflow"
              labelKey="settings.nav.workflow"
              icon={GitBranch}
              anchorRef={workflowAnchorRef}
              children={WORKFLOW_CHILDREN}
            />

            {SECTIONS_BOTTOM.map((section) => (
              <SettingsNavItem
                key={section.path}
                to={`/app/settings/${section.path}`}
                labelKey={section.key}
                icon={section.icon}
              />
            ))}

            {/* Utilisateurs & équipes */}
            <div className="contents md:block md:mt-4">
              <SettingsNavGroup
                id="settings.teams"
                labelKey="settings.nav.usersTeamsGroup"
                icon={UsersRound}
                anchorRef={teamAnchorRef}
                children={TEAM_CHILDREN}
              />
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
