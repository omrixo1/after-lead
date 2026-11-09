import { useRef, type ComponentType, type RefObject } from 'react'
import {
  Bell,
  Blocks,
  Building2,
  ClipboardCheck,
  GitBranch,
  LayoutGrid,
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

import { canManageApps } from '@/auth/access'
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
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import { SettingsDirtyProvider } from '@/pages/settings/settings-ui'

const SECTIONS_PERSONAL = [
  { path: 'profil', key: 'settings.nav.account' as const, icon: User },
  { path: 'apparence', key: 'settings.nav.appearance' as const, icon: Palette },
  { path: 'notifications', key: 'settings.nav.notifications' as const, icon: Bell },
  { path: 'securite', key: 'settings.nav.security' as const, icon: ShieldCheck },
]

const CHANNELS_CHILDREN = [
  { path: 'canaux', key: 'settings.channelsGroup.tab.shops' as const, end: true },
  { path: 'canaux/canaux-vente', key: 'settings.channelsGroup.tab.salesChannels' as const, end: false },
]

const INTEGRATIONS_CHILDREN = [
  { path: 'integrations', key: 'settings.integrationsGroup.tab.catalog' as const, end: true },
  {
    path: 'integrations/connexions',
    key: 'settings.integrationsGroup.tab.connections' as const,
    end: false,
  },
]

const WORKFLOW_CHILDREN = [
  { path: 'workflow', key: 'settings.workflowGroup.tab.stages' as const, end: true },
  {
    path: 'workflow/transporteurs',
    key: 'settings.workflowGroup.tab.carrierStages' as const,
    end: false,
  },
  { path: 'workflow/creation', key: 'settings.workflowGroup.tab.orderCreation' as const, end: false },
]

const CONFIRMATION_CHILDREN_BASE = [
  { path: 'confirmation/horaires', key: 'settings.confirmationGroup.tab.horaires' as const, end: false },
  { path: 'confirmation/file', key: 'settings.confirmationGroup.tab.file' as const, end: false },
  {
    path: 'confirmation/resultats',
    key: 'settings.confirmationGroup.tab.resultats' as const,
    end: false,
  },
  {
    path: 'confirmation/priorisation',
    key: 'settings.confirmationGroup.tab.priorisation' as const,
    end: false,
  },
]

const CONFIRMATION_POINTS_CHILD = {
  path: 'confirmation/points',
  key: 'settings.confirmationGroup.tab.points' as const,
  end: false,
}

const TEAM_CHILDREN = [
  { path: 'users', key: 'settings.nav.users' as const, end: true },
  { path: 'teams', key: 'settings.nav.teams' as const, end: false },
  { path: 'presence', key: 'settings.nav.presence' as const, end: false },
  { path: 'assistant-ia', key: 'settings.nav.aiAccess' as const, end: false },
]

const childLinkClass = navTreeChildClass
const childPillClass = navTreeChildActiveClass

type SettingsIcon = ComponentType<{ className?: string; strokeWidth?: number }>

function ReadOnlyBadge() {
  const { t } = useI18n()
  return (
    <span className="ms-auto rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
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
}: {
  to: string
  labelKey: MessageKey
  icon: SettingsIcon
  forceActive?: boolean
  readOnly?: boolean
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
          <span className="min-w-0 flex-1 truncate">{t(labelKey)}</span>
          {readOnly ? <ReadOnlyBadge /> : null}
        </>
      )}
    </NavLink>
  )
}

function SettingsNavGroup({
  id,
  labelKey,
  icon: Icon,
  anchorRef,
  children,
  readOnly = false,
}: {
  id: NavGroupId
  labelKey: MessageKey
  icon: SettingsIcon
  anchorRef: RefObject<HTMLDivElement | null>
  children: ReadonlyArray<{ path: string; key: MessageKey; end: boolean; readOnly?: boolean }>
  readOnly?: boolean
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const location = useLocation()
  const containsActive = children.some((child) =>
    location.pathname.startsWith(`/app/settings/${child.path}`),
  )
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
            readOnly={child.readOnly ?? readOnly}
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
                  className={cn(childLinkClass, 'justify-between')}
                  activeClassName={childPillClass}
                >
                  <span>{t(child.key)}</span>
                  {(child.readOnly ?? readOnly) ? <ReadOnlyBadge /> : null}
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
  const { user, token } = useAuth()
  const location = useLocation()
  const { access, can } = useMyAccess(token)
  const isAdmin = Boolean(access?.isAdmin) || canManageApps(user)
  const channelsAnchorRef = useRef<HTMLDivElement | null>(null)
  const integrationsAnchorRef = useRef<HTMLDivElement | null>(null)
  const workflowAnchorRef = useRef<HTMLDivElement | null>(null)
  const confirmationAnchorRef = useRef<HTMLDivElement | null>(null)
  const inventoryAnchorRef = useRef<HTMLDivElement | null>(null)
  const teamAnchorRef = useRef<HTMLDivElement | null>(null)

  const canWorkspace = isAdmin || can('settings.manage')
  const canWorkflow = isAdmin || can('orders.settings')
  const canConfirmation = isAdmin || can('confirmation.settings')
  const canSeePoints = CONFIRMATION_MANAGERS.has(user?.membershipRole ?? '')
  const canInventory = isAdmin || can('inventory.view') || can('products.settings')
  const canInventoryEdit = isAdmin || can('products.settings') || can('orders.settings')
  const canDelivery = isAdmin || can('delivery.view')
  const canDeliveryEdit = isAdmin || can('delivery.manage')
  const canActivity = isAdmin || can('activity.view') || Boolean(user)
  const canActivityEdit = isAdmin
  const canUsers = isAdmin || can('users.manage')

  const confirmationChildren = [
    ...CONFIRMATION_CHILDREN_BASE,
    ...(canSeePoints ? [CONFIRMATION_POINTS_CHILD] : []),
  ]

  const inventoryReadOnly = !canInventoryEdit
  const inventoryChildren = [
    ...(canInventory
      ? [{ path: 'inventaire/source', key: 'settings.inv.tab.source' as const, end: false, readOnly: inventoryReadOnly }]
      : []),
    ...(canWorkflow
      ? [{ path: 'inventaire/regles-stock', key: 'settings.workflowGroup.tab.stockRules' as const, end: false }]
      : []),
    ...(canInventory
      ? [
          { path: 'inventaire/alertes', key: 'settings.inv.tab.alerts' as const, end: false, readOnly: inventoryReadOnly },
          { path: 'inventaire/entrepot', key: 'settings.inv.tab.wms' as const, end: false, readOnly: inventoryReadOnly },
          {
            path: 'inventaire/codes-emplacements',
            key: 'wms.structure.rule.title' as const,
            end: false,
            readOnly: inventoryReadOnly,
          },
        ]
      : []),
  ]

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

            {canWorkspace || canWorkflow || canConfirmation || canInventory || canDelivery ? (
              <p className="mb-2 mt-4 hidden px-2.5 text-[11px] font-medium uppercase tracking-wide text-neutral-500 md:block">
                {t('settings.nav.groupWorkspace')}
              </p>
            ) : null}

            {canWorkspace ? (
              <>
                <SettingsNavItem
                  to="/app/settings/entreprise"
                  labelKey="settings.nav.company"
                  icon={Building2}
                />
                <SettingsNavItem
                  to="/app/settings/modules"
                  labelKey="settings.nav.modules"
                  icon={LayoutGrid}
                />
                <SettingsNavGroup
                  id="settings.channels"
                  labelKey="settings.nav.channels"
                  icon={Store}
                  anchorRef={channelsAnchorRef}
                  children={CHANNELS_CHILDREN}
                />
                <SettingsNavGroup
                  id="settings.integrations"
                  labelKey="settings.nav.integrations"
                  icon={Blocks}
                  anchorRef={integrationsAnchorRef}
                  children={INTEGRATIONS_CHILDREN}
                />
              </>
            ) : null}

            {canWorkflow ? (
              <SettingsNavGroup
                id="settings.workflow"
                labelKey="settings.nav.workflow"
                icon={GitBranch}
                anchorRef={workflowAnchorRef}
                children={WORKFLOW_CHILDREN}
              />
            ) : null}

            {canConfirmation ? (
              <SettingsNavGroup
                id="settings.confirmation"
                labelKey="settings.nav.confirmation"
                icon={ClipboardCheck}
                anchorRef={confirmationAnchorRef}
                children={confirmationChildren}
                readOnly={!canSeePoints && !isAdmin}
              />
            ) : null}

            {inventoryChildren.length ? (
              <SettingsNavGroup
                id="settings.inventory"
                labelKey="settings.nav.inventory"
                icon={Package}
                anchorRef={inventoryAnchorRef}
                children={inventoryChildren}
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

            {canActivity ? (
              <SettingsNavItem
                to="/app/settings/activite"
                labelKey="settings.nav.activity"
                icon={ScrollText}
                readOnly={!canActivityEdit}
              />
            ) : null}

            {canUsers ? (
              <div className="contents md:block md:mt-4">
                <SettingsNavGroup
                  id="settings.teams"
                  labelKey="settings.nav.usersTeamsGroup"
                  icon={UsersRound}
                  anchorRef={teamAnchorRef}
                  children={TEAM_CHILDREN}
                />
              </div>
            ) : null}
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
