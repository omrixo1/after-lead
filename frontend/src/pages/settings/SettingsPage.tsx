import { useRef, type ComponentType, type RefObject } from 'react'
import {
  Bell,
  Blocks,
  Building2,
  ClipboardCheck,
  GitBranch,
  Package,
  Palette,
  ScrollText,
  ShieldCheck,
  Store,
  Truck,
  User,
  UsersRound,
} from 'lucide-react'
import { NavLink, Outlet, Navigate, useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import {
  NavTreeCollapse,
  NavTreeGroup,
  NavTreeGroupHeader,
  NavTreeLink,
  navTreeChildActiveClass,
  navTreeChildClass,
  navTreeChildrenClass,
} from '@/components/layout/nav-tree'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useNavGroupState, type NavGroupId } from '@/lib/nav-groups'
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

const INTEGRATIONS_CHILDREN = [
  { path: 'integrations', key: 'settings.integrationsGroup.tab.catalog', end: true },
  { path: 'integrations/connexions', key: 'settings.integrationsGroup.tab.connections', end: false },
] as const

const WORKFLOW_CHILDREN = [
  { path: 'workflow', key: 'settings.workflowGroup.tab.stages', end: true },
  { path: 'workflow/regles-stock', key: 'settings.workflowGroup.tab.stockRules', end: false },
  { path: 'workflow/transporteurs', key: 'settings.workflowGroup.tab.carrierStages', end: false },
  { path: 'workflow/creation', key: 'settings.workflowGroup.tab.orderCreation', end: false },
] as const

const CONFIRMATION_CHILDREN_BASE = [
  { path: 'confirmation/horaires', key: 'settings.confirmationGroup.tab.horaires', end: false },
  { path: 'confirmation/file', key: 'settings.confirmationGroup.tab.file', end: false },
  { path: 'confirmation/resultats', key: 'settings.confirmationGroup.tab.resultats', end: false },
  { path: 'confirmation/priorisation', key: 'settings.confirmationGroup.tab.priorisation', end: false },
] as const

const CONFIRMATION_POINTS_CHILD = {
  path: 'confirmation/points',
  key: 'settings.confirmationGroup.tab.points' as const,
  end: false,
}

const SECTIONS_BOTTOM = [
  { path: 'inventaire', key: 'settings.nav.inventory', icon: Package },
  { path: 'livraison', key: 'settings.nav.shipping', icon: Truck },
  { path: 'activite', key: 'settings.nav.activity', icon: ScrollText },
] as const

const TEAM_CHILDREN = [
  { path: 'users', key: 'settings.nav.users', end: true },
  { path: 'teams', key: 'settings.nav.teams', end: false },
  { path: 'presence', key: 'settings.nav.presence', end: false },
  { path: 'assistant-ia', key: 'settings.nav.aiAccess', end: false },
] as const

const childLinkClass = navTreeChildClass
const childPillClass = navTreeChildActiveClass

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
 * contient la page active s’ouvre à l’arrivée, puis se replie librement
 * au clic (voir useNavGroupState). En mobile (nav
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
  const containsActive = children.some((child) =>
    location.pathname.startsWith(`/app/settings/${child.path}`),
  )
  // Le clic fait toujours foi, même dans le groupe de la page active.
  const { open, onToggle } = useNavGroupState(token, id, containsActive)
  return (
    <div className="contents md:block">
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
        <NavTreeGroup
          open={open}
          anchorRef={anchorRef}
          svgClassName="text-neutral-300 dark:text-neutral-600"
          className="flex flex-col gap-[2px]"
        >
          <div ref={anchorRef}>
            <NavTreeGroupHeader
              open={open}
              onToggle={onToggle}
              icon={<Icon />}
              label={t(labelKey)}
              className="w-auto shrink-0 whitespace-nowrap md:w-full md:shrink md:whitespace-normal"
              chevronClassName="hidden md:block"
            />
          </div>
          <NavTreeCollapse open={open}>
            <div className={navTreeChildrenClass}>
              {children.map((child) => (
                <NavTreeLink
                  key={child.path}
                  to={`/app/settings/${child.path}`}
                  end={child.end}
                  className={childLinkClass}
                  activeClassName={childPillClass}
                >
                  {t(child.key)}
                </NavTreeLink>
              ))}
            </div>
          </NavTreeCollapse>
        </NavTreeGroup>
      </div>
    </div>
  )
}

const CONFIRMATION_MANAGERS = new Set(['OWNER', 'TENANT_ADMIN'])

export function SettingsLayout() {
  const { t } = useI18n()
  const { user } = useAuth()
  const location = useLocation()
  const channelsAnchorRef = useRef<HTMLDivElement | null>(null)
  const integrationsAnchorRef = useRef<HTMLDivElement | null>(null)
  const workflowAnchorRef = useRef<HTMLDivElement | null>(null)
  const confirmationAnchorRef = useRef<HTMLDivElement | null>(null)
  const teamAnchorRef = useRef<HTMLDivElement | null>(null)
  const canSeePoints = CONFIRMATION_MANAGERS.has(user?.membershipRole ?? '')
  const confirmationChildren = canSeePoints
    ? [...CONFIRMATION_CHILDREN_BASE, CONFIRMATION_POINTS_CHILD]
    : [...CONFIRMATION_CHILDREN_BASE]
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
            'md:sticky md:top-0 md:h-full md:w-[220px] md:overflow-y-auto md:border-b-0 md:border-r md:p-4 md:py-5 md:ps-4 md:pe-2',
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

            {/* Intégrations : Catalogue · Connexions */}
            <SettingsNavGroup
              id="settings.integrations"
              labelKey="settings.nav.integrations"
              icon={Blocks}
              anchorRef={integrationsAnchorRef}
              children={INTEGRATIONS_CHILDREN}
            />

            {/* Workflow des commandes */}
            <SettingsNavGroup
              id="settings.workflow"
              labelKey="settings.nav.workflow"
              icon={GitBranch}
              anchorRef={workflowAnchorRef}
              children={WORKFLOW_CHILDREN}
            />

            {/* Confirmation : Horaires · File · Résultats · Priorisation · Points */}
            <SettingsNavGroup
              id="settings.confirmation"
              labelKey="settings.nav.confirmation"
              icon={ClipboardCheck}
              anchorRef={confirmationAnchorRef}
              children={confirmationChildren}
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
