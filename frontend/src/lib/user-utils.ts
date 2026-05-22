import type { AuthUser } from '@/auth/types'

export function isDriverMode(user: AuthUser | null | undefined): boolean {
  if (!user) return false
  return !user.isSuperAdmin
}
