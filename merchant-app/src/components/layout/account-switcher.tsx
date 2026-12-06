import { SegmentedControl, toast } from '@afterlead/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bug,
  Check,
  ChevronsUpDown,
  Keyboard,
  Languages,
  LogOut,
  Palette,
  Plus,
  SunMoon,
  UserRound,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { useNavigate } from 'react-router-dom'

import { canManageApps, isPlatformUser } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
import { useBugReport } from '@/components/bug-report/bug-report-context'
import { CreateWorkspaceDialog } from '@/components/layout/create-workspace-dialog'
import { KeyboardShortcutsDialog } from '@/components/layout/keyboard-shortcuts-dialog'
import { useSidebarCollapsed } from '@/components/layout/shell-frame'
import { useRailSide, RailTooltip } from '@/components/layout/sidebar-rail'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { OPEN_ACCOUNT_SWITCHER_EVENT } from '@/lib/account-switcher-events'
import { setAppLocale, useI18n, type MessageKey } from '@/lib/i18n'
import {
  ACCOUNT_SWITCHER_ARIA,
  ACCOUNT_SWITCHER_CODE,
  ACCOUNT_SWITCHER_SHORTCUT,
  SHORTCUT_BUG,
} from '@/lib/keyboard-shortcuts'
import { persistUserLocale, type AppLocale } from '@/lib/locale-preferences'
import { patchPreferences } from '@/lib/me-api'
import { getThemePreference, setThemePreference, subscribeTheme } from '@/lib/theme'
import type { AppearanceTheme } from '@/lib/appearance'
import { cn } from '@/lib/utils'
import { stableLogoColor } from '@/lib/workspace-logo-color'
import { fetchWorkspaces, switchWorkspace, type WorkspaceRow } from '@/lib/workspace-api'
import { applyWorkspaceSwitch } from '@/lib/workspace-switch'
import {
  abortWorkspaceSwitchOverlay,
  beginWorkspaceSwitchOverlay,
  isWorkspaceSwitchInFlight,
} from '@/lib/workspace-switch-state'

/** Search field only appears past this many stores. */
const ACCOUNT_SWITCHER_SEARCH_THRESHOLD = 6

const ROLE_KEY: Record<MembershipRole, MessageKey> = {
  OWNER: 'workspace.role.OWNER',
  TENANT_ADMIN: 'workspace.role.TENANT_ADMIN',
  AGENT: 'workspace.role.AGENT',
  COURIER: 'workspace.role.COURIER',
  PREPARATEUR: 'workspace.role.PREPARATEUR',
}

const LOCALE_ORDER: readonly AppLocale[] = ['fr', 'ar', 'en']
const THEME_ORDER: readonly AppearanceTheme[] = ['light', 'dark', 'system']

const THEME_LABEL: Record<AppearanceTheme, MessageKey> = {
  light: 'acct.themeLight',
  dark: 'acct.themeDark',
  system: 'acct.themeSystem',
}

function initialsOf(source: string): string {
  const local = source.split('@')[0] ?? source
  const parts = local.split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase()
  return local.slice(0, 2).toUpperCase()
}

function StoreMark({
  name,
  logo,
  seed,
  sizePx,
}: {
  name: string
  logo?: string | null
  seed: string
  sizePx: 24 | 28
}) {
  const radius = sizePx === 28 ? 8 : 6
  if (logo) {
    return (
      <img
        src={logo}
        alt=""
        width={sizePx}
        height={sizePx}
        className="shrink-0 object-cover"
        style={{ width: sizePx, height: sizePx, borderRadius: radius }}
      />
    )
  }
  const initial = name.trim().slice(0, 1).toUpperCase() || '?'
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center font-medium text-white"
      style={{
        width: sizePx,
        height: sizePx,
        borderRadius: radius,
        backgroundColor: stableLogoColor(seed, 32),
        fontSize: sizePx === 28 ? 13 : 11,
      }}
    >
      {initial}
    </span>
  )
}

const rowClass =
  'flex w-full items-center gap-2.5 rounded-lg px-2 text-start text-body-md outline-none transition-colors disabled:opacity-60 ' +
  'hover:bg-neutral-100 focus-visible:bg-neutral-100 dark:hover:bg-white/[0.08] dark:focus-visible:bg-white/[0.08]'

function MenuRow({
  icon,
  children,
  hint,
  tone,
  onClick,
}: {
  icon: ReactNode
  children: ReactNode
  hint?: string
  tone?: 'critical'
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-menu-item=""
      onClick={onClick}
      className={cn(
        rowClass,
        'h-9 [&_svg]:size-4 [&_svg]:shrink-0',
        tone === 'critical'
          ? 'text-critical-strong [&_svg]:text-critical-strong'
          : '[&_svg]:text-muted-foreground',
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint ? (
        <span dir="ltr" className="text-body-sm text-muted-foreground">
          {hint}
        </span>
      ) : null}
    </button>
  )
}

function SegmentRow({
  icon,
  label,
  children,
}: {
  icon: ReactNode
  label: string
  children: ReactNode
}) {
  return (
    <div
      data-segmented=""
      className="flex h-9 items-center gap-2.5 px-2 text-body-md [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {children}
    </div>
  )
}

/**
 * Sidebar bottom block (Shopify style): store + account in one control.
 * Opens a popover with the user's stores (existing session-pinned switch flow:
 * full-app skeleton, no hard reload) and the account menu.
 * ⌘⇧S opens it from anywhere; ↑/↓ move, Enter activates, Esc closes.
 */
export function AccountSwitcher() {
  const { t, locale } = useI18n()
  const { token, user, logout, applySession } = useAuth()
  const { collapsed } = useSidebarCollapsed()
  const railSide = useRailSide()
  const { openBugReport } = useBugReport()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const listId = useId()

  const [open, setOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const contentRef = useRef<HTMLDivElement | null>(null)
  const skipFocusRestore = useRef(false)

  const themePref = useSyncExternalStore(
    subscribeTheme,
    getThemePreference,
    (): AppearanceTheme => 'system',
  )

  const listQ = useQuery({
    queryKey: ['auth', 'workspaces', user?.id, user?.tenantId],
    queryFn: () => fetchWorkspaces(token!),
    enabled: Boolean(token && user?.id),
    staleTime: 60_000,
  })

  const workspaces = listQ.data?.workspaces ?? []
  const active =
    workspaces.find((w) => w.active) ??
    workspaces.find((w) => w.tenantId === user?.tenantId) ??
    workspaces[0] ??
    null

  const showSearch = workspaces.length > ACCOUNT_SWITCHER_SEARCH_THRESHOLD
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return workspaces
    return workspaces.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        w.slug.toLowerCase().includes(q) ||
        (w.shopDomain ?? '').toLowerCase().includes(q),
    )
  }, [workspaces, query])

  const switchMut = useMutation({
    mutationFn: (row: WorkspaceRow) => switchWorkspace(token!, row.tenantId),
    onSuccess: (res) => applyWorkspaceSwitch(qc, res, applySession),
    onError: (_err, row) => {
      abortWorkspaceSwitchOverlay()
      toast.error(t('workspace.switchError', { name: row.name }))
    },
  })

  // The switch overlay owns the blocking UI. Do not tie this to mutation isPending:
  // a soft remount can leave a stale pending observer and lock the rows.
  const busy = isWorkspaceSwitchInFlight()

  const email = user?.email || user?.phone || ''
  const displayName = user?.fullName?.trim() || email.split('@')[0] || '—'
  const firstName = displayName.split(/\s+/)[0] || displayName
  const initials = initialsOf(user?.fullName?.trim() || email || '?')
  const roleLabel =
    user?.platformRole === 'SUPER_ADMIN'
      ? t('role.super')
      : user?.platformRole === 'PLATFORM_ADMIN'
        ? t('role.admin')
        : active
          ? t(ROLE_KEY[active.role])
          : user?.membershipRole
            ? t(ROLE_KEY[user.membershipRole])
            : ''

  const storeName = active?.name ?? user?.tenantName ?? t('acct.stores')
  const storeLogo = active?.logo ?? user?.tenantLogo
  const storeSeed = active?.tenantId ?? user?.tenantId ?? storeName
  const subline = roleLabel ? t('acct.subline', { user: firstName, role: roleLabel }) : firstName
  const tooltip = t('acct.tooltip', { store: storeName, user: firstName })
  const canAddStore = !isPlatformUser(user) && canManageApps(user)

  // Open from anywhere: ⌘⇧S / Ctrl+Shift+S toggles, `requestOpenAccountSwitcher()` opens.
  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        !e.altKey &&
        e.code === ACCOUNT_SWITCHER_CODE
      ) {
        e.preventDefault()
        setQuery('')
        setOpen((v) => !v)
      }
    }
    function onRequest() {
      setQuery('')
      setOpen(true)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_ACCOUNT_SWITCHER_EVENT, onRequest)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_ACCOUNT_SWITCHER_EVENT, onRequest)
    }
  }, [])

  useEffect(() => {
    // Warm Accueil JS chunk only — no tenant data.
    if (open) void import('@/pages/home/HomePage')
  }, [open])

  const focusInitial = useCallback(() => {
    const root = contentRef.current
    if (!root) return
    const target =
      root.querySelector<HTMLElement>('input[data-menu-item]') ??
      root.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ??
      root.querySelector<HTMLElement>('[data-menu-item]')
    target?.focus()
  }, [])

  /** Close, then run `action` without the popover handing focus back over a dialog / page. */
  function closeThen(action: () => void) {
    skipFocusRestore.current = true
    setOpen(false)
    window.setTimeout(action, 0)
  }

  function onSelectStore(row: WorkspaceRow) {
    if (row.active || busy || isWorkspaceSwitchInFlight()) return
    skipFocusRestore.current = true
    setOpen(false)
    beginWorkspaceSwitchOverlay({
      tenantId: row.tenantId,
      name: row.name,
      logo: row.logo,
    })
    switchMut.mutate(row)
  }

  function onSelectTheme(next: AppearanceTheme) {
    setThemePreference(next)
    if (!token) return
    void patchPreferences(token, { appearance: { theme: next } }).catch(() => {
      /* offline: the local cache is already applied */
    })
  }

  async function onSelectLocale(next: AppLocale) {
    if (!token || next === locale) return
    const previous = locale
    setAppLocale(next)
    try {
      await persistUserLocale(token, next)
    } catch {
      setAppLocale(previous)
    }
  }

  function onMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    // Segmented controls own ←/→/↑/↓ inside their own group.
    if ((e.target as HTMLElement).closest('[data-segmented]')) return
    e.preventDefault()
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>('[data-menu-item]:not(:disabled)'),
    )
    if (items.length === 0) return
    const idx = items.indexOf(document.activeElement as HTMLElement)
    const next =
      e.key === 'ArrowDown'
        ? items[Math.min(idx + 1, items.length - 1)]
        : items[Math.max(idx - 1, 0)]
    next?.focus()
    next?.scrollIntoView({ block: 'nearest' })
  }

  function changeOpen(next: boolean) {
    setQuery('')
    setOpen(next)
  }

  const trigger = collapsed ? (
    <button
      type="button"
      aria-label={tooltip}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-keyshortcuts={ACCOUNT_SWITCHER_ARIA}
      data-testid="account-switcher-trigger"
      className="mx-auto flex size-10 shrink-0 items-center justify-center rounded-[10px] outline-none transition-colors hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-white/30 aria-expanded:bg-white/[0.06]"
    >
      <StoreMark name={storeName} logo={storeLogo} seed={storeSeed} sizePx={28} />
    </button>
  ) : (
    <button
      type="button"
      aria-label={t('acct.trigger')}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-keyshortcuts={ACCOUNT_SWITCHER_ARIA}
      data-testid="account-switcher-trigger"
      className="group flex h-12 w-full items-center gap-2.5 rounded-[13px] px-2 text-start outline-none transition-colors hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-white/30 aria-expanded:bg-white/[0.06]"
    >
      <StoreMark name={storeName} logo={storeLogo} seed={storeSeed} sizePx={28} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-md font-medium text-[#fcfcfc]">{storeName}</span>
        <span className="block truncate text-body-sm text-[#a6a6a6]">{subline}</span>
      </span>
      <ChevronsUpDown className="size-4 shrink-0 text-[#a6a6a6]" aria-hidden />
    </button>
  )

  return (
    <>
      <Popover open={open} onOpenChange={changeOpen}>
        {collapsed ? (
          <RailTooltip label={tooltip} hint={ACCOUNT_SWITCHER_SHORTCUT}>
            <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          </RailTooltip>
        ) : (
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        )}
        <PopoverContent
          ref={contentRef}
          align={collapsed ? 'end' : 'start'}
          side={collapsed ? railSide : 'top'}
          sideOffset={collapsed ? 12 : 8}
          collisionPadding={8}
          aria-label={t('acct.trigger')}
          className="w-[280px] max-w-[calc(100vw-1rem)] rounded-2xl p-0"
          onKeyDown={onMenuKeyDown}
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            focusInitial()
          }}
          onCloseAutoFocus={(e) => {
            if (skipFocusRestore.current) {
              e.preventDefault()
              skipFocusRestore.current = false
            }
          }}
        >
          <div className="p-1.5">
            <p className="px-2 pb-1 pt-1.5 text-body-sm text-muted-foreground">{t('acct.stores')}</p>
            {showSearch ? (
              <div className="px-0.5 pb-1.5">
                <Input
                  data-menu-item=""
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('acct.searchStores')}
                  aria-label={t('acct.searchStores')}
                  aria-controls={listId}
                  className="h-8 text-body-md"
                />
              </div>
            ) : null}
            <div
              id={listId}
              role="listbox"
              aria-label={t('acct.stores')}
              className="max-h-[min(40vh,280px)] overflow-y-auto"
            >
              {filtered.length === 0 ? (
                <p className="px-2 py-3 text-center text-body-md text-muted-foreground">
                  {t('acct.noMatch')}
                </p>
              ) : (
                filtered.map((w) => (
                  <button
                    key={w.tenantId}
                    type="button"
                    role="option"
                    aria-selected={w.active}
                    data-menu-item=""
                    disabled={busy}
                    onClick={() => onSelectStore(w)}
                    className={cn(rowClass, 'h-10')}
                  >
                    <StoreMark name={w.name} logo={w.logo} seed={w.tenantId} sizePx={24} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body-md leading-5">{w.name}</span>
                      {w.shopDomain?.trim() ? (
                        <span className="block truncate text-body-sm leading-[16px] text-muted-foreground">
                          {w.shopDomain.trim()}
                        </span>
                      ) : null}
                    </span>
                    {w.active ? (
                      <Check className="size-4 shrink-0 text-primary" aria-hidden />
                    ) : (
                      <span className="size-4 shrink-0" aria-hidden />
                    )}
                  </button>
                ))
              )}
            </div>
            {canAddStore ? (
              <button
                type="button"
                data-menu-item=""
                disabled={busy}
                onClick={() => closeThen(() => setCreateOpen(true))}
                className={cn(rowClass, 'h-10 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground')}
              >
                <span className="grid size-6 shrink-0 place-items-center">
                  <Plus aria-hidden />
                </span>
                <span className="min-w-0 flex-1 truncate">{t('acct.addStore')}</span>
              </button>
            ) : null}
          </div>

          <div role="separator" className="h-px bg-surface-border" />

          <div className="p-1.5">
            <div className="flex items-center gap-2.5 px-2 py-2">
              <Avatar className="size-8 rounded-full">
                <AvatarFallback className="rounded-full bg-neutral-100 text-body-sm font-semibold text-neutral-700 dark:bg-white/10 dark:text-neutral-100">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="truncate text-body-md font-medium">{displayName}</div>
                {email ? (
                  <div className="truncate text-body-sm text-muted-foreground">{email}</div>
                ) : null}
              </div>
            </div>
            <MenuRow
              icon={<UserRound aria-hidden />}
              onClick={() => closeThen(() => navigate('/app/settings/compte'))}
            >
              {t('acct.myAccount')}
            </MenuRow>
            <MenuRow
              icon={<Palette aria-hidden />}
              onClick={() => closeThen(() => navigate('/app/settings/compte?tab=apparence'))}
            >
              {t('acct.appearance')}
            </MenuRow>
            <SegmentRow icon={<SunMoon aria-hidden />} label={t('acct.theme')}>
              <SegmentedControl
                ariaLabel={t('acct.theme')}
                items={THEME_ORDER.map((id) => ({ id, label: t(THEME_LABEL[id]) }))}
                value={themePref}
                onChange={(id) => onSelectTheme(id as AppearanceTheme)}
              />
            </SegmentRow>
            <SegmentRow icon={<Languages aria-hidden />} label={t('acct.language')}>
              <SegmentedControl
                ariaLabel={t('acct.language')}
                items={LOCALE_ORDER.map((id) => ({ id, label: id.toUpperCase() }))}
                value={locale}
                onChange={(id) => void onSelectLocale(id as AppLocale)}
              />
            </SegmentRow>
            <MenuRow icon={<Keyboard aria-hidden />} onClick={() => closeThen(() => setShortcutsOpen(true))}>
              {t('acct.shortcuts')}
            </MenuRow>
            <MenuRow
              icon={<Bug aria-hidden />}
              hint={SHORTCUT_BUG}
              onClick={() => closeThen(() => openBugReport())}
            >
              {t('acct.reportBug')}
            </MenuRow>
            <MenuRow
              icon={<LogOut aria-hidden />}
              tone="critical"
              onClick={() =>
                closeThen(() => {
                  logout()
                  navigate('/login', { replace: true })
                })
              }
            >
              {t('acct.logout')}
            </MenuRow>
          </div>
        </PopoverContent>
      </Popover>

      <CreateWorkspaceDialog open={createOpen} onOpenChange={setCreateOpen} />
      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </>
  )
}
