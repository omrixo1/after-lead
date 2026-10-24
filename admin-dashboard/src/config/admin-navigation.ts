import {
  Building2,
  LayoutDashboard,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react'

export type AdminNavItem = {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

export const ADMIN_NAV: AdminNavItem[] = [
  { to: '/', label: 'Vue d’ensemble', icon: LayoutDashboard, end: true },
  { to: '/tenants', label: 'Tenants', icon: Building2 },
  { to: '/users', label: 'Utilisateurs', icon: Users },
  { to: '/ai', label: 'IA', icon: Sparkles },
]

/** @deprecated Alias legacy */
export const OWNER_NAV = ADMIN_NAV
