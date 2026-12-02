import { LogOut, Store } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { shopifyFont } from '@/components/layout/shell-frame'
import { RailTooltip } from '@/components/layout/sidebar-rail'
import { StoreMarkIcon } from '@/components/layout/StoreSwitcher'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'

type UserMenuProps = {
  variant: 'topbar' | 'sidebar'
  collapsed?: boolean
}

function initialsFromEmail(email: string): string {
  const local = email.split('@')[0] ?? email
  const parts = local.split(/[._-]+/).filter(Boolean)
  if (parts.length >= 2) {
    return (parts[0]![0]! + parts[1]![0]!).toUpperCase()
  }
  return local.slice(0, 2).toUpperCase()
}

export function UserMenu({ variant, collapsed }: UserMenuProps) {
  const { user, logout } = useAuth()
  const { locale, t } = useI18n()
  const navigate = useNavigate()
  const isTopbar = variant === 'topbar'
  const {
    boutiqueId,
    boutique,
    boutiques,
    showSwitcher,
    allowAllOption,
    select,
  } = useStoreScope()

  // Phone-only employees have no e-mail: fall back to the phone number.
  const label = user?.email || user?.phone || '—'
  const displayName = user?.fullName?.trim() || label.split('@')[0] || '—'
  const initials = user ? initialsFromEmail(user.fullName?.trim() || user.email || user.phone || '?') : '—'
  const role =
    user?.platformRole === 'SUPER_ADMIN'
      ? t('role.super')
      : user?.platformRole === 'PLATFORM_ADMIN'
        ? t('role.admin')
        : null

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  const trigger = (
        <Button
          variant="ghost"
          size={isTopbar ? 'icon' : undefined}
          aria-label={collapsed ? displayName : undefined}
          className={cn(
            'rounded-full',
            isTopbar
              ? 'size-8 shrink-0 p-0'
              : collapsed
                ? 'mx-auto size-[40px] shrink-0 justify-center rounded-[10px] p-0 text-[#e3e3e3] hover:bg-white/[0.07] hover:text-white aria-expanded:bg-white/[0.11] aria-expanded:text-white'
                : 'h-[32px] w-full justify-start gap-[8px] overflow-hidden rounded-[8px] px-[8px] text-left text-[13px] leading-[20px] font-[550] text-[#e3e3e3] hover:bg-[#303030] hover:text-white aria-expanded:bg-[#303030] aria-expanded:text-white',
          )}
        >
          <Avatar
            className={cn(
              'shrink-0',
              isTopbar
                ? 'size-8 rounded-full border border-slate-200/90 dark:border-border'
                : collapsed
                ? 'size-6 rounded-[6px] after:rounded-[6px] after:border-0'
                : 'size-5 rounded-[4px] after:rounded-[4px] after:border-0',
            )}
          >
            <AvatarFallback
              className={
                isTopbar
                  ? 'bg-slate-100 text-xs font-semibold text-slate-700 dark:bg-muted dark:text-foreground'
                  : 'rounded-[4px] bg-[#2c6ecb] text-[9px] font-semibold text-white'
              }
            >
              {initials}
            </AvatarFallback>
          </Avatar>
          {variant === 'sidebar' && !collapsed ? (
            <span className="min-w-0 flex-1 truncate text-left text-[13px] leading-[20px] font-[550] text-inherit">
              {displayName}
            </span>
          ) : null}
        </Button>
  )

  return (
    <DropdownMenu>
      {variant === 'sidebar' && collapsed ? (
        <RailTooltip label={displayName}>
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        </RailTooltip>
      ) : (
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      )}
      <DropdownMenuContent
        className="w-[240px] rounded-[10px] border border-surface-border bg-surface-3 p-1.5 text-[#303030] shadow-pop dark:text-[#e3e3e3]"
        style={shopifyFont}
        align="end"
        side={isTopbar ? 'bottom' : locale === 'ar' ? 'left' : 'right'}
      >
        <div className="flex items-center gap-2.5 px-2 py-2">
          <Avatar className="size-9 rounded-full">
            <AvatarFallback className="rounded-full bg-[#f3f3f3] text-[12px] font-[650] text-[#303030] dark:bg-white/10 dark:text-white">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="truncate text-[13px] leading-[18px] font-[650] text-[#1a1a1a] dark:text-white">{displayName}</div>
            <div className="truncate text-[12px] leading-[16px] font-[450] text-[#616161] dark:text-[#a3a3a3]">{label}</div>
            {role ? (
              <div className="mt-1 inline-flex rounded-md bg-[#f3f3f3] px-1.5 py-px text-[11px] leading-[14px] font-[550] text-[#616161] dark:bg-white/10 dark:text-[#c7c7c7]">
                {role}
              </div>
            ) : null}
          </div>
        </div>
        {boutiques.length > 0 ? (
          <>
            <DropdownMenuSeparator className="bg-[#ebebeb] dark:bg-white/10" />
            <DropdownMenuLabel className="px-2 py-1 text-[11px] font-[550] uppercase tracking-wide text-[#8a8a8a]">
              {t('brandFilter.active')}
            </DropdownMenuLabel>
            {showSwitcher ? (
              <>
                {allowAllOption ? (
                  <DropdownMenuItem
                    onSelect={() => select(null)}
                    className="h-8 gap-2 rounded-md px-2 text-[13px] leading-[20px] font-[550]"
                  >
                    <Store className="size-4 text-[#616161] dark:text-[#a3a3a3]" />
                    <span className="min-w-0 flex-1 truncate">{t('brandFilter.all')}</span>
                    {!boutiqueId ? <span className="text-[11px] text-[#8a8a8a]">✓</span> : null}
                  </DropdownMenuItem>
                ) : null}
                {boutiques.map((b) => (
                  <DropdownMenuItem
                    key={b.id}
                    onSelect={() => select(b.id)}
                    className="h-8 gap-2 rounded-md px-2 text-[13px] leading-[20px] font-[550]"
                  >
                    <StoreMarkIcon name={b.name} logo={b.logo} color={b.color} size="size-4" />
                    <span className="min-w-0 flex-1 truncate">{b.name}</span>
                    {b.id === boutiqueId ? <span className="text-[11px] text-[#8a8a8a]">✓</span> : null}
                  </DropdownMenuItem>
                ))}
              </>
            ) : (
              <div className="flex items-center gap-2 px-2 py-1.5 text-[13px]">
                <StoreMarkIcon
                  name={boutique?.name}
                  logo={boutique?.logo}
                  color={boutique?.color}
                  size="size-4"
                />
                <span className="min-w-0 flex-1 truncate font-[550]">{boutique?.name ?? t('brandFilter.all')}</span>
              </div>
            )}
          </>
        ) : null}
        <DropdownMenuSeparator className="bg-[#ebebeb] dark:bg-white/10" />
        <DropdownMenuItem
          onSelect={handleLogout}
          className="h-8 gap-2 rounded-md px-2 text-[13px] leading-[20px] font-[550] text-[#303030] focus:bg-[#f3f3f3] focus:text-[#1a1a1a] dark:text-[#e3e3e3] dark:focus:bg-white/10 dark:focus:text-white"
        >
          <LogOut className="size-4 text-[#616161] dark:text-[#a3a3a3]" />
          {t('account.logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
