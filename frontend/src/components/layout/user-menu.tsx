import { LogOut, Settings, UserRound } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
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
  const navigate = useNavigate()
  const isTopbar = variant === 'topbar'
  const isCollapsedSidebar = variant === 'sidebar' && collapsed

  const label = user?.email ?? '—'
  const initials = user ? initialsFromEmail(user.email) : '—'

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={isTopbar || isCollapsedSidebar ? 'icon' : undefined}
          className={cn(
            'rounded-full',
            isTopbar || isCollapsedSidebar
              ? 'size-8 shrink-0 p-0'
              : 'h-auto w-full justify-start gap-3 rounded-md px-2 py-2 text-left hover:bg-[#f4f7f6] dark:hover:bg-muted/60',
          )}
        >
          <span className="relative inline-flex shrink-0">
            <Avatar className={cn(isTopbar ? 'size-8' : 'size-9', 'border border-slate-200/90 dark:border-border')}>
              <AvatarFallback className="bg-slate-100 text-xs font-semibold text-slate-700 dark:bg-muted dark:text-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
            <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-white bg-[#64748B] dark:border-background" />
          </span>
          {variant === 'sidebar' && !collapsed ? (
            <span className="min-w-0 flex-1 truncate text-left text-sm font-medium leading-tight text-slate-900 dark:text-foreground">
              {label.split('@')[0]}
              <span className="block truncate text-xs font-normal text-slate-500 dark:text-muted-foreground">
                {label}
              </span>
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="end" side={isTopbar ? 'bottom' : 'right'}>
        <DropdownMenuLabel>My account</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem>
          <UserRound className="size-4" />
          Profile
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/settings/profil')}>
          <Settings className="size-4" />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={handleLogout}>
          <LogOut className="size-4" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
