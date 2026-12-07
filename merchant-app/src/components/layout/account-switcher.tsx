import { toast } from '@afterlead/ui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bug, Check, ChevronsUpDown, CirclePlus, LogOut, UserRound } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'
import { useNavigate } from 'react-router-dom'

import { canManageApps, isPlatformUser } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
import { useBugReport } from '@/components/bug-report/bug-report-context'
import { CreateWorkspaceDialog } from '@/components/layout/create-workspace-dialog'
import { useSidebarCollapsed } from '@/components/layout/shell-frame'
import { useRailSide, RailTooltip } from '@/components/layout/sidebar-rail'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { OPEN_ACCOUNT_SWITCHER_EVENT } from '@/lib/account-switcher-events'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  ACCOUNT_SWITCHER_ARIA,
  ACCOUNT_SWITCHER_CODE,
  ACCOUNT_SWITCHER_SHORTCUT,
  SHORTCUT_BUG,
  STORE_SHORTCUT_MAX,
  storeShortcutIndex,
  storeShortcutLabel,
} from '@/lib/keyboard-shortcuts'
import { cn } from '@/lib/utils'
import { stableLogoGradient } from '@/lib/workspace-logo-color'
import { isTestWorkspace, stripTestSuffix } from '@/lib/workspace-kind'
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

function initialsOf(source: string): string {
  const local = source.split('@')[0] ?? source
  const parts = local.split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase()
  return local.slice(0, 2).toUpperCase()
}

/** Secondary text: #595959 on white (7:1), #b3b3b3 on the dark popover (≥ 5:1 on every row state). */
const USER_AVATAR_FROM = '#2563eb'
const USER_AVATAR_TO = '#1d4ed8'
const USER_AVATAR_GRADIENT = `linear-gradient(140deg, ${USER_AVATAR_FROM}, ${USER_AVATAR_TO})`
const secondaryText = 'text-[#595959] dark:text-[#b3b3b3]'

const MARK_RADIUS = { 24: 8, 28: 9, 30: 10 } as const
const MARK_FONT = { 24: 11, 28: 12, 30: 12 } as const

/** Store logo: the real (Shopify / company) logo when there is one, else the initial on a soft gradient. */
function StoreMark({
  name,
  logo,
  seed,
  sizePx,
  onDark = false,
}: {
  name: string
  logo?: string | null
  seed: string
  sizePx: keyof typeof MARK_RADIUS
  /** Sits on the dark sidebar (ring stays light in both themes). */
  onDark?: boolean
}) {
  const radius = MARK_RADIUS[sizePx]
  const initial = name.trim().slice(0, 1).toUpperCase() || '?'
  return (
    <span
      aria-hidden
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden font-semibold text-white"
      style={{
        width: sizePx,
        height: sizePx,
        borderRadius: radius,
        fontSize: MARK_FONT[sizePx],
        backgroundImage: logo ? undefined : stableLogoGradient(seed),
      }}
    >
      {logo ? (
        <img src={logo} alt="" width={sizePx} height={sizePx} className="size-full object-cover" />
      ) : (
        initial
      )}
      <span
        className={cn(
          'pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset',
          logo && !onDark ? 'ring-black/10 dark:ring-white/12' : 'ring-white/12',
        )}
      />
    </span>
  )
}

/** Menu row (stores, add, account): the highlight follows focus — arrows and the pointer both move it. */
/**
 * Dimensions are px on purpose (Shopify 2026 account-menu spec, like the sidebar rows): rem utilities would
 * follow the 14 px root and shrink every row.
 */
const rowClass =
  'flex w-full items-center gap-[10px] rounded-[10px] px-[10px] text-start text-body-md outline-none transition-colors duration-150 ' +
  'disabled:opacity-60 focus:bg-black/[0.05] dark:focus:bg-white/[0.06] motion-reduce:transition-none'

function focusOnHover(e: MouseEvent<HTMLElement>) {
  const el = e.currentTarget
  if (!(el instanceof HTMLButtonElement && el.disabled)) el.focus({ preventScroll: true })
}

/** 24px icon box, 16px glyph. */
function RowIcon({ children, tone }: { children: ReactNode; tone?: 'critical' }) {
  return (
    <span
      className={cn(
        'grid size-[24px] shrink-0 place-items-center [&_svg]:size-[16px] [&_svg]:shrink-0',
        tone === 'critical' ? 'text-[#c70a24] dark:text-[#ff8a80]' : 'text-[#616161] dark:text-[#a3a3a3]',
      )}
    >
      {children}
    </span>
  )
}

function Chip({ children }: { children: ReactNode }) {
  return (
    <kbd
      dir="ltr"
      className={cn(
        'shrink-0 rounded-[5px] bg-black/[0.05] px-[5px] font-sans text-body-xs font-medium leading-[16px] dark:bg-white/[0.08]',
        secondaryText,
      )}
    >
      {children}
    </kbd>
  )
}

function MenuRow({
  icon,
  children,
  hint,
  tone,
  disabled,
  onClick,
}: {
  icon: ReactNode
  children: ReactNode
  hint?: string
  tone?: 'critical'
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-menu-item=""
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={focusOnHover}
      className={cn(rowClass, 'h-[36px]', tone === 'critical' && 'text-[#c70a24] dark:text-[#ff8a80]')}
    >
      <RowIcon tone={tone}>{icon}</RowIcon>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint ? <Chip>{hint}</Chip> : null}
    </button>
  )
}

function Separator() {
  return <div role="separator" className={cn('mx-[6px] my-[4px] h-px bg-black/[0.07] dark:bg-white/[0.08]')} />
}

/**
 * Sidebar bottom block (Shopify style): store + account in one control.
 * Opens a popover with the user's stores (existing session-pinned switch flow:
 * full-app skeleton, no hard reload) and a short account menu.
 * ⌘⇧S opens it from anywhere, ⌘1…⌘9 go straight to the n-th store; ↑/↓ move the highlight,
 * Enter activates, Esc closes (focus returns to the trigger).
 */
export function AccountSwitcher() {
  const { t } = useI18n()
  const { token, user, logout, applySession } = useAuth()
  const { collapsed } = useSidebarCollapsed()
  const railSide = useRailSide()
  const { openBugReport } = useBugReport()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const listId = useId()

  const [open, setOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [query, setQuery] = useState('')
  const contentRef = useRef<HTMLDivElement | null>(null)
  const skipFocusRestore = useRef(false)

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

  // ⌘1…⌘9 / Ctrl+1…9: the n-th store of the account (list order, stable), from anywhere.
  const latest = useRef({ workspaces, select: onSelectStore })
  useEffect(() => {
    latest.current = { workspaces, select: onSelectStore }
  })
  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      const n = storeShortcutIndex(e)
      if (n === null || n > STORE_SHORTCUT_MAX) return
      const row = latest.current.workspaces[n - 1]
      if (!row || row.active) return
      e.preventDefault()
      latest.current.select(row)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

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

  function onMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
      case 'Home':
      case 'End':
        break
      default:
        return
    }
    // Home / End stay local to a text field (the stores search).
    const inField = (e.target as HTMLElement).tagName === 'INPUT'
    if (inField && /^(Home|End)$/.test(e.key)) return
    e.preventDefault()
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLElement>('[data-menu-item]:not(:disabled)'),
    )
    if (items.length === 0) return
    const idx = items.indexOf(document.activeElement as HTMLElement)
    let next: HTMLElement | undefined
    switch (e.key) {
      case 'Home':
        next = items[0]
        break
      case 'End':
        next = items[items.length - 1]
        break
      case 'ArrowDown':
        next = items[Math.min(idx + 1, items.length - 1)]
        break
      default:
        next = items[Math.max(idx - 1, 0)]
    }
    next?.focus()
    next?.scrollIntoView({ block: 'nearest' })
  }

  function changeOpen(next: boolean) {
    setQuery('')
    setOpen(next)
  }

  // Current store on top, the others below in list order (their ⌘n keeps following that order).
  const shortcutOf = (row: WorkspaceRow) => {
    const n = workspaces.indexOf(row) + 1
    return n >= 1 && n <= STORE_SHORTCUT_MAX ? storeShortcutLabel(n) : null
  }
  const currentRow = filtered.find((w) => w.active) ?? null
  const otherRows = filtered.filter((w) => !w.active)
  const currentDomain = currentRow?.shopDomain?.trim() ?? ''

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
      <StoreMark name={storeName} logo={storeLogo} seed={storeSeed} sizePx={28} onDark />
    </button>
  ) : (
    <button
      type="button"
      aria-label={t('acct.trigger')}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-keyshortcuts={ACCOUNT_SWITCHER_ARIA}
      data-testid="account-switcher-trigger"
      className={cn(
        'group flex h-[44px] w-full items-center gap-[8px] rounded-[13px] bg-white/[0.11] ps-[8px] pe-[6px] text-start outline-none',
        'shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04),inset_0_1px_1px_rgba(255,255,255,0.06),inset_0_0_12px_1px_rgba(255,255,255,0.06)]',
        'transition-colors duration-150 hover:bg-white/[0.14] focus-visible:ring-2 focus-visible:ring-white/30 aria-expanded:bg-white/[0.14] motion-reduce:transition-none',
      )}
    >
      <StoreMark name={storeName} logo={storeLogo} seed={storeSeed} sizePx={28} onDark />
      <span className="flex min-w-0 flex-1 flex-col items-start">
        <span dir="auto" className={cn('block max-w-full truncate text-body-md font-medium leading-[16px] text-[#fcfcfc]')}>{storeName}</span>
        <span dir="auto" className="block max-w-full truncate text-body-sm leading-[16px] text-[#a6a6a6]">{subline}</span>
      </span>
      <ChevronsUpDown className="size-[14px] shrink-0 text-[#a6a6a6]" aria-hidden />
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
          data-al-account-menu=""
          align={collapsed ? 'end' : 'start'}
          side={collapsed ? railSide : 'top'}
          sideOffset={collapsed ? 12 : 8}
          collisionPadding={8}
          aria-label={t('acct.trigger')}
          className={cn(
            'w-[288px] max-w-[calc(100vw-1rem)] rounded-[16px] p-[6px] ltr:origin-bottom-left rtl:origin-bottom-right',
            'bg-white text-popover-foreground shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_1px_2px_rgba(0,0,0,0.08),0_12px_32px_-8px_rgba(0,0,0,0.35)]',
            'dark:bg-[#1c1c1c] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_16px_40px_-8px_rgba(0,0,0,0.7)]',
          )}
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
          <p className={cn('px-[10px] pb-[4px] pt-[6px] text-body-xs font-medium leading-[16px]', secondaryText)}>
            {t('acct.stores')}
          </p>
          {showSearch ? (
            <div className={cn('px-[2px] pb-[6px]')}>
              <Input
                data-menu-item=""
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('acct.searchStores')}
                aria-label={t('acct.searchStores')}
                aria-controls={listId}
                className={cn('h-[32px] text-body-md')}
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
              <p className={cn('px-[10px] py-[12px] text-center text-body-md', secondaryText)}>{t('acct.noMatch')}</p>
            ) : null}
            {currentRow ? (
              <button
                type="button"
                role="option"
                aria-selected
                data-menu-item=""
                disabled={busy}
                onClick={() => onSelectStore(currentRow)}
                onMouseEnter={focusOnHover}
                className={cn(
                  rowClass,
                  'h-[48px] bg-black/[0.05] dark:bg-white/[0.07] focus:bg-black/[0.08] dark:focus:bg-white/[0.11]',
                )}
              >
                <StoreMark name={currentRow.name} logo={currentRow.logo} seed={currentRow.tenantId} sizePx={30} />
                <span className="flex min-w-0 flex-1 flex-col items-start">
                  <span dir="auto" className={cn('block max-w-full truncate text-body-md font-semibold leading-[17px]')}>{currentRow.name}</span>
                  {currentDomain ? (
                    <span dir="auto" className={cn('block max-w-full truncate text-body-sm leading-[16px]', secondaryText)}>{currentDomain}</span>
                  ) : null}
                </span>
                <Check className={cn('size-[16px] shrink-0')} aria-hidden />
              </button>
            ) : null}
            {otherRows.map((w) => {
              const chip = shortcutOf(w)
              return (
                <button
                  key={w.tenantId}
                  type="button"
                  role="option"
                  aria-selected={false}
                  data-menu-item=""
                  disabled={busy}
                  onClick={() => onSelectStore(w)}
                  onMouseEnter={focusOnHover}
                  className={cn(rowClass, 'h-[36px]')}
                >
                  <StoreMark name={w.name} logo={w.logo} seed={w.tenantId} sizePx={24} />
                  <span dir="auto" className={cn('min-w-0 truncate font-medium')}>
                    {isTestWorkspace(w) ? stripTestSuffix(w.name) : w.name}
                  </span>
                  {isTestWorkspace(w) ? (
                    <Badge variant="caution" className={cn('h-[18px] shrink-0 rounded-[6px] px-[6px]')}>
                      {t('acct.testTag')}
                    </Badge>
                  ) : null}
                  <span className="min-w-0 flex-1" />
                  {chip ? <Chip>{chip}</Chip> : null}
                </button>
              )
            })}
          </div>
          {canAddStore ? (
            <MenuRow
              icon={<CirclePlus aria-hidden />}
              disabled={busy}
              onClick={() => closeThen(() => setCreateOpen(true))}
            >
              {t('acct.addStore')}
            </MenuRow>
          ) : null}

          <Separator />

          <div className={cn('flex items-center gap-[10px] px-[10px] py-[8px]')}>
            <Avatar className={cn('size-[28px] rounded-full')}>
              <AvatarFallback
                className="rounded-full text-body-xs font-semibold text-white"
                style={{ backgroundImage: USER_AVATAR_GRADIENT }}
              >
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col items-start">
              <div dir="auto" className={cn('max-w-full truncate text-body-md font-medium leading-[16px]')}>{displayName}</div>
              {email ? <div dir="auto" className={cn('max-w-full truncate text-body-sm leading-[16px]', secondaryText)}>{email}</div> : null}
            </div>
          </div>
          <MenuRow icon={<UserRound aria-hidden />} onClick={() => closeThen(() => navigate('/app/settings/compte'))}>
            {t('acct.myAccount')}
          </MenuRow>
          <MenuRow icon={<Bug aria-hidden />} hint={SHORTCUT_BUG} onClick={() => closeThen(() => openBugReport())}>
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
        </PopoverContent>
      </Popover>

      <CreateWorkspaceDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  )
}
