import { useEffect, type ComponentType } from 'react'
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
import { LayoutGroup, motion } from 'motion/react'
import { NavLink, Navigate, useLocation } from 'react-router-dom'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { LayoutContentOutlet } from '@/components/layout/LayoutContentOutlet'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { resolveNav, SETTINGS_NAV } from '@/lib/nav-config'
import { PAGE_SCROLL_PAD } from '@/lib/page-layout'
import { prefetchAllSettingsChunks, prefetchRoute } from '@/lib/route-prefetch'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import { SettingsPageSkeleton } from '@/pages/settings/settings-page-skeleton'
import { SettingsDirtyProvider } from '@/pages/settings/settings-ui'

type SettingsIcon = ComponentType<{ className?: string; strokeWidth?: number }>

const SETTINGS_ICONS: Record<string, SettingsIcon> = {
  'settings.account': User,
  'settings.company': Building2,
  'settings.brands': Store,
  'settings.team': UsersRound,
  'settings.workflow': GitBranch,
  'settings.confirmation': ClipboardCheck,
  'settings.inventory': Package,
  'settings.shipping': Truck,
  'settings.ai': Sparkles,
  'settings.activity': ScrollText,
}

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
      onPointerEnter={() => prefetchRoute(to, null)}
      onFocus={() => prefetchRoute(to, null)}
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
            <motion.span
              layoutId="settings-nav-rail"
              aria-hidden
              className="absolute inset-y-1 start-0 w-0.5 rounded-full bg-primary"
              transition={{ type: 'spring', stiffness: 420, damping: 36 }}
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

  useEffect(() => {
    let cancelled = false
    const run = () => {
      if (!cancelled) prefetchAllSettingsChunks()
    }
    const w = window as Window &
      typeof globalThis & {
        requestIdleCallback?: (cb: IdleRequestCallback) => number
        cancelIdleCallback?: (id: number) => void
      }
    if (typeof w.requestIdleCallback === 'function' && typeof w.cancelIdleCallback === 'function') {
      const id = w.requestIdleCallback(run)
      return () => {
        cancelled = true
        w.cancelIdleCallback?.(id)
      }
    }
    const id = globalThis.setTimeout(run, 200)
    return () => {
      cancelled = true
      globalThis.clearTimeout(id)
    }
  }, [])

  if (location.pathname === '/app/settings' || location.pathname === '/app/settings/') {
    return <Navigate to="/app/settings/compte" replace />
  }

  const resolved = resolveNav(location.pathname, location.search)
  const visible = SETTINGS_NAV.filter((item) => {
    if (item.id === 'settings.account') return true
    if (item.id === 'settings.company' || item.id === 'settings.brands') return canWorkspace
    if (item.id === 'settings.team' || item.id === 'settings.ai') return canUsers
    if (item.id === 'settings.workflow') return canWorkflow
    if (item.id === 'settings.confirmation') return canConfirmation
    if (item.id === 'settings.inventory') return canInventory
    if (item.id === 'settings.shipping') return canDelivery
    if (item.id === 'settings.activity') return canActivity
    return true
  })

  return (
    <SettingsDirtyProvider>
      <div className="flex h-full min-h-0 flex-col overflow-hidden md:flex-row">
        <aside
          data-testid="settings-nav"
          className={cn(
            'w-full shrink-0 border-b border-surface-border bg-surface-2 p-3',
            'md:sticky md:top-0 md:h-full md:w-[220px] md:overflow-y-auto md:border-b-0 md:border-r md:p-4 md:py-5 md:ps-4 md:pe-2',
          )}
        >
          <p className="mb-2 hidden px-2.5 text-body-xs uppercase tracking-wide text-neutral-500 md:block">
            {t('nav.settings')}
          </p>
          <LayoutGroup id="settings-nav">
            <nav className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:gap-0.5 md:overflow-x-visible md:pb-0">
              {visible.map((item) => (
                <SettingsNavItem
                  key={item.id}
                  to={item.to}
                  labelKey={item.labelKey}
                  icon={SETTINGS_ICONS[item.id] ?? User}
                  forceActive={resolved.settingsMenuId === item.id}
                  readOnly={
                    (item.id === 'settings.shipping' && !canDeliveryEdit) ||
                    (item.id === 'settings.activity' && !canActivityEdit)
                  }
                />
              ))}
            </nav>
          </LayoutGroup>
        </aside>
        <div
          data-page-scroll=""
          className={cn('min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden', PAGE_SCROLL_PAD)}
        >
          <div className="mx-auto w-full max-w-[960px]">
            <LayoutContentOutlet fallback={<SettingsPageSkeleton variant="form" />} />
          </div>
        </div>
      </div>
    </SettingsDirtyProvider>
  )
}
