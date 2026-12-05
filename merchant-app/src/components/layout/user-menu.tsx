import { LogOut } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { shopifyFont } from '@/components/layout/shell-frame'
import { RailTooltip } from '@/components/layout/sidebar-rail'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
 DropdownMenu,
 DropdownMenuContent,
 DropdownMenuItem,
 DropdownMenuSeparator,
 DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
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
 ? 'mx-auto size-[40px] shrink-0 justify-center rounded-[10px] p-0 text-ink hover:bg-surface/[0.07] hover:text-ink aria-expanded:bg-surface/[0.11] aria-expanded:text-ink'
 : 'h-[32px] w-full justify-start gap-[8px] overflow-hidden rounded-[8px] px-[8px] text-left text-body-md font-[550] text-ink hover:bg-fill-active hover:text-ink aria-expanded:bg-fill-active aria-expanded:text-ink',
 )}
 >
 <Avatar
 className={cn(
 'shrink-0',
 isTopbar
 ? 'size-8 rounded-full border border-default/90 dark:border-border'
 : collapsed
 ? 'size-6 rounded-[6px] after:rounded-[6px] after:border-0'
 : 'size-5 rounded-[4px] after:rounded-[4px] after:border-0',
 )}
 >
 <AvatarFallback
 className={
 isTopbar
 ? 'bg-fill text-xs font-medium text-ink dark:bg-muted dark:text-foreground'
 // typography-ignore: icon/badge glyph size
 : 'rounded-[4px] bg-fill-active text-[9px] font-medium text-ink'
 }
 >
 {initials}
 </AvatarFallback>
 </Avatar>
 {variant === 'sidebar' && !collapsed ? (
 <span className="min-w-0 flex-1 truncate text-left text-body-md font-[550] text-inherit">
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
 className="w-[240px] rounded-[10px] border border-surface-border bg-surface-3 p-1.5 text-ink shadow-pop text-ink"
 style={shopifyFont}
 align="end"
 side={isTopbar ? 'bottom' : locale === 'ar' ? 'left' : 'right'}
 >
 <div className="flex items-center gap-2.5 px-2 py-2">
 <Avatar className="size-9 rounded-full">
 <AvatarFallback className="rounded-full bg-surface text-body-sm font-[650] text-ink bg-surface/10 text-ink">
 {initials}
 </AvatarFallback>
 </Avatar>
 <div className="min-w-0">
 <div className="truncate text-body-md font-[650] text-ink text-ink">{displayName}</div>
 <div className="truncate text-label-sm font-[450] text-ink text-ink-secondary">{label}</div>
 {role ? (
 <div className="mt-1 inline-flex rounded-md bg-surface px-1.5 py-px text-body-xs font-[550] text-ink bg-surface/10 text-ink">
 {role}
 </div>
 ) : null}
 </div>
 </div>
 <DropdownMenuSeparator className="bg-fill-hover bg-surface/10" />
 <DropdownMenuItem
 onSelect={handleLogout}
 className="h-8 gap-2 rounded-md px-2 text-body-md font-[550] text-ink focus:bg-surface focus:text-ink text-ink focus:bg-surface/10 focus:text-ink"
 >
 <LogOut className="size-4 text-ink text-ink-secondary" />
 {t('account.logout')}
 </DropdownMenuItem>
 </DropdownMenuContent>
 </DropdownMenu>
 )
}
