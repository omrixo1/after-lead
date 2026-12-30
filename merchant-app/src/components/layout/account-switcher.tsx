import {
  Bug,
  Check,
  ChevronsUpDown,
  CirclePlus,
  Clock,
  LogOut,
  UserRound,
} from 'lucide-react'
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

import { isPlatformUser, hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import type { MembershipRole } from '@/auth/types'
import { useBugReport } from '@/components/bug-report/bug-report-context'
import { useSidebarCollapsed } from '@/components/layout/shell-frame'
import { useRailSide, RailTooltip } from '@/components/layout/sidebar-rail'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Input } from '@/components/ui/input'
import { APP_SEARCH_INPUT_PROPS } from '@afterlead/ui'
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
import { useStoreScope, type StoreScopeBoutique } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'
import { LogoImg } from '@/components/layout/logo-mark'
import { usableLogoUrl } from '@afterlead/shared'
import { stableLogoGradient } from '@/lib/workspace-logo-color'
import { isWorkspaceSwitchInFlight } from '@/lib/workspace-switch-state'

/** Search field only appears past this many stores. */
const ACCOUNT_SWITCHER_SEARCH_THRESHOLD = 6
export const SHOPIFY_INTEGRATION_PATH = '/app/settings/integrations/p/shopify'
export const CONNECT_SHOPIFY_STORE_PATH = `${SHOPIFY_INTEGRATION_PATH}?add=1`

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

const MARK_RADIUS = { 22: 6, 24: 8, 28: 9, 30: 10 } as const
const MARK_FONT = { 22: 10, 24: 11, 28: 12, 30: 12 } as const

/** Shared chrome for the sidebar account trigger + bug button (dark rail #0a0a0a). */
export const SIDEBAR_ACCOUNT_CHROME =
  'bg-white/[0.11] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04),inset_0_1px_1px_rgba(255,255,255,0.06),inset_0_0_12px_1px_rgba(255,255,255,0.06)] ' +
  'transition-colors duration-150 hover:bg-white/[0.14] focus-visible:ring-2 focus-visible:ring-white/30 motion-reduce:transition-none'

/** Brand / workspace mark: real logo when present, else solid brand colour when set, else soft gradient. */
function StoreMark({
  name,
  logo,
  color,
  seed,
  sizePx,
  onDark = false,
}: {
  name: string
  logo?: string | null
  color?: string | null
  seed: string
  sizePx: keyof typeof MARK_RADIUS
  /** Sits on the dark sidebar (ring stays light in both themes). */
  onDark?: boolean
}) {
  const radius = MARK_RADIUS[sizePx]
  const initial = name.trim().slice(0, 1).toUpperCase() || '?'
  const trimmedColor = color?.trim() || null
  const logoUrl = usableLogoUrl(logo)
  const fallback = initial
  return (
    <span
      aria-hidden
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden font-semibold text-white"
      style={{
        width: sizePx,
        height: sizePx,
        borderRadius: radius,
        fontSize: MARK_FONT[sizePx],
        backgroundColor: trimmedColor ?? undefined,
        backgroundImage: !trimmedColor ? stableLogoGradient(seed) : undefined,
      }}
    >
      <LogoImg
        src={logoUrl}
        width={sizePx}
        height={sizePx}
        className="size-full object-cover"
        fallback={fallback}
      />
      <span
        className={cn(
          'pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset',
          logoUrl && !onDark ? 'ring-black/10 dark:ring-white/12' : 'ring-white/12',
        )}
      />
    </span>
  )
}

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
  leading,
  children,
  description,
  hint,
  tone,
  disabled,
  onClick,
}: {
  icon?: ReactNode
  /** Replaces the 24px icon box (e.g. a store mark). */
  leading?: ReactNode
  children: ReactNode
  /** Second line (44px row). */
  description?: ReactNode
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
      className={cn(
        rowClass,
        description ? 'h-[44px]' : 'h-[36px]',
        tone === 'critical' && 'text-[#c70a24] dark:text-[#ff8a80]',
      )}
    >
      {leading ?? <RowIcon tone={tone}>{icon}</RowIcon>}
      {description ? (
        <span className="flex min-w-0 flex-1 flex-col items-start">
          <span dir="auto" className="block max-w-full truncate font-medium leading-[17px]">
            {children}
          </span>
          <span className={cn('flex max-w-full items-center gap-[4px] text-body-sm leading-[16px]', secondaryText)}>
            {description}
          </span>
        </span>
      ) : (
        <span className="min-w-0 flex-1 truncate">{children}</span>
      )}
      {hint ? <Chip>{hint}</Chip> : null}
    </button>
  )
}

function Separator() {
  return <div role="separator" className={cn('mx-[6px] my-[4px] h-px bg-black/[0.07] dark:bg-white/[0.08]')} />
}

/**
 * Sidebar bottom block:
 * 1. « Boutiques » — accessible brands of the current workspace (« Toutes les boutiques » first,
 *    then each brand with colour, logo, and Shopify domain). Picking one sets Membership.selectedBoutiqueId.
 *    « Ajouter une boutique » connects another Shopify store inside this workspace (owner/admin only).
 * 2. Account actions. (One company per account — no Entreprises / workspace switcher for normal users.)
 */
export function AccountSwitcher() {
  const { t } = useI18n()
  const { user, logout } = useAuth()
  const { collapsed } = useSidebarCollapsed()
  const railSide = useRailSide()
  const { openBugReport } = useBugReport()
  const navigate = useNavigate()
  const listId = useId()

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const contentRef = useRef<HTMLDivElement | null>(null)
  const skipFocusRestore = useRef(false)

  const {
    boutiqueId,
    boutique: activeBoutique,
    boutiques,
    pendingStores,
    select: selectBoutique,
  } = useStoreScope()

  // One company per account: Boutiques only — no Entreprises / Créer une entreprise.
  const showSearch = boutiques.length > ACCOUNT_SWITCHER_SEARCH_THRESHOLD
  const trimmedQuery = query.trim().toLowerCase()
  const showAllOption = useMemo(() => {
    if (!trimmedQuery) return true
    return t('acct.allStores').toLowerCase().includes(trimmedQuery)
  }, [trimmedQuery, t])
  const filteredBoutiques = useMemo(() => {
    if (!trimmedQuery) return boutiques
    return boutiques.filter(
      (b) =>
        b.name.toLowerCase().includes(trimmedQuery) ||
        (b.shopDomain ?? '').toLowerCase().includes(trimmedQuery),
    )
  }, [boutiques, trimmedQuery])
  const filteredPending = useMemo(() => {
    if (!trimmedQuery) return pendingStores
    return pendingStores.filter((p) => p.shopDomain.toLowerCase().includes(trimmedQuery))
  }, [pendingStores, trimmedQuery])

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
        : user?.membershipRole
          ? t(ROLE_KEY[user.membershipRole])
          : ''

  const triggerName = activeBoutique?.name ?? user?.tenantName ?? t('acct.stores')
  const triggerLogo = activeBoutique ? activeBoutique.logo : (user?.tenantLogo ?? null)
  const triggerColor = activeBoutique?.color ?? null
  const triggerSeed = activeBoutique?.id ?? user?.tenantId ?? triggerName
  const subline = roleLabel ? t('acct.subline', { user: firstName, role: roleLabel }) : firstName
  const tooltip = t('acct.tooltip', { store: triggerName, user: firstName })
  const canAddStore = !isPlatformUser(user) && hasUiPermission('settings.brands')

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
    // Prefetch Accueil for the post-switch landing — skip in Vitest so the async
    // HomePage→charts→d3 import cannot finish after happy-dom is torn down.
    if (!open || import.meta.env.MODE === 'test') return
    void import('@/pages/home/HomePage')
  }, [open])

  function onPickBoutique(id: string | null) {
    if (busy) return
    setOpen(false)
    if (id === boutiqueId) return
    selectBoutique(id)
  }

  // ⌘1…⌘9 / Ctrl+1…9: the n-th boutique of the current workspace, from anywhere.
  const latest = useRef({ boutiques, boutiqueId, pick: onPickBoutique })
  useEffect(() => {
    latest.current = { boutiques, boutiqueId, pick: onPickBoutique }
  })
  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      const n = storeShortcutIndex(e)
      if (n === null || n > STORE_SHORTCUT_MAX) return
      const row = latest.current.boutiques[n - 1]
      if (!row) return
      e.preventDefault()
      if (row.id === latest.current.boutiqueId) return
      latest.current.pick(row.id)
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

  const shortcutOf = (row: StoreScopeBoutique) => {
    const n = boutiques.indexOf(row) + 1
    return n >= 1 && n <= STORE_SHORTCUT_MAX ? storeShortcutLabel(n) : null
  }
  const allSelected = boutiqueId === null
  const noStoreMatches =
    !showAllOption && filteredBoutiques.length === 0 && filteredPending.length === 0

  const trigger = collapsed ? (
    <button
      type="button"
      aria-label={tooltip}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-keyshortcuts={ACCOUNT_SWITCHER_ARIA}
      data-testid="account-switcher-trigger"
      className={cn(
        'mx-auto flex size-[36px] shrink-0 items-center justify-center rounded-[12px] outline-none',
        SIDEBAR_ACCOUNT_CHROME,
        'aria-expanded:bg-white/[0.14]',
      )}
    >
      <StoreMark
        name={triggerName}
        logo={triggerLogo}
        color={triggerColor}
        seed={triggerSeed}
        sizePx={22}
        onDark
      />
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
        'group flex h-[36px] w-full items-center gap-[8px] rounded-[12px] ps-[6px] pe-[8px] text-start outline-none',
        SIDEBAR_ACCOUNT_CHROME,
        'aria-expanded:bg-white/[0.14]',
      )}
    >
      <StoreMark
        name={triggerName}
        logo={triggerLogo}
        color={triggerColor}
        seed={triggerSeed}
        sizePx={22}
        onDark
      />
      <span className="flex min-w-0 flex-1 flex-col items-start justify-center">
        <span
          dir="auto"
          className="block max-w-full truncate text-body-sm font-medium leading-[14px] text-[#fcfcfc]"
        >
          {triggerName}
        </span>
        <span dir="auto" className="block max-w-full truncate text-body-xs leading-[13px] text-[#a6a6a6]">
          {subline}
        </span>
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
                {...APP_SEARCH_INPUT_PROPS}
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
            {noStoreMatches ? (
              <p className={cn('px-[10px] py-[12px] text-center text-body-md', secondaryText)}>{t('acct.noMatch')}</p>
            ) : null}
            {showAllOption ? (
              <button
                type="button"
                role="option"
                aria-selected={allSelected}
                data-menu-item=""
                disabled={busy}
                onClick={() => onPickBoutique(null)}
                onMouseEnter={focusOnHover}
                className={cn(
                  rowClass,
                  'h-[36px]',
                  allSelected && 'bg-black/[0.05] dark:bg-white/[0.07] focus:bg-black/[0.08] dark:focus:bg-white/[0.11]',
                )}
              >
                <StoreMark
                  name={user?.tenantName ?? t('acct.allStores')}
                  logo={user?.tenantLogo ?? null}
                  seed={user?.tenantId ?? 'all-stores'}
                  sizePx={24}
                />
                <span className={cn('min-w-0 flex-1 truncate', allSelected ? 'font-semibold' : 'font-medium')}>
                  {t('acct.allStores')}
                </span>
                {allSelected ? <Check className="size-[16px] shrink-0" aria-hidden /> : null}
              </button>
            ) : null}
            {filteredBoutiques.map((b) => {
              const selected = b.id === boutiqueId
              const domain = b.shopDomain?.trim() ?? ''
              const chip = !selected ? shortcutOf(b) : null
              const dotColor = b.logo && b.color?.trim() ? b.color.trim() : null
              return (
                <button
                  key={b.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-menu-item=""
                  disabled={busy}
                  onClick={() => onPickBoutique(b.id)}
                  onMouseEnter={focusOnHover}
                  className={cn(
                    rowClass,
                    domain ? 'h-[44px]' : 'h-[36px]',
                    selected && 'bg-black/[0.05] dark:bg-white/[0.07] focus:bg-black/[0.08] dark:focus:bg-white/[0.11]',
                  )}
                >
                  <StoreMark
                    name={b.name}
                    logo={b.logo}
                    color={b.color}
                    seed={b.id}
                    sizePx={domain ? 28 : 24}
                  />
                  <span className="flex min-w-0 flex-1 flex-col items-start">
                    <span className="flex max-w-full items-center gap-[6px]">
                      {dotColor ? (
                        <span
                          aria-hidden
                          className="size-[7px] shrink-0 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                      ) : null}
                      <span
                        dir="auto"
                        className={cn(
                          'block truncate text-body-md leading-[17px]',
                          selected ? 'font-semibold' : 'font-medium',
                        )}
                      >
                        {b.name}
                      </span>
                    </span>
                    {domain ? (
                      <span dir="auto" className={cn('block max-w-full truncate text-body-sm leading-[16px]', secondaryText)}>
                        {domain}
                      </span>
                    ) : null}
                  </span>
                  {selected ? (
                    <Check className="size-[16px] shrink-0" aria-hidden />
                  ) : chip ? (
                    <Chip>{chip}</Chip>
                  ) : null}
                </button>
              )
            })}
          </div>
          {filteredPending.length > 0 ? (
            <div data-testid="account-switcher-pending">
              {filteredPending.map((p) => (
                <MenuRow
                  key={p.requestId}
                  leading={<StoreMark name={p.shopDomain} seed={p.requestId} sizePx={28} />}
                  description={
                    <>
                      <Clock className="size-3 shrink-0" aria-hidden />
                      <span className="truncate">{t('acct.pendingStore')}</span>
                    </>
                  }
                  disabled={busy || !canAddStore}
                  onClick={() => closeThen(() => navigate(SHOPIFY_INTEGRATION_PATH))}
                >
                  {p.shopDomain}
                </MenuRow>
              ))}
            </div>
          ) : null}
          {canAddStore ? (
            <MenuRow
              icon={<CirclePlus aria-hidden />}
              disabled={busy}
              onClick={() => closeThen(() => navigate(CONNECT_SHOPIFY_STORE_PATH))}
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

    </>
  )
}
