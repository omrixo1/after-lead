import type { AuthUser } from '@/auth/types'

const DRIVER_ROLE_RE = /livreur|delivery|driver|coursier/i

export function isDriverRole(role: { slug: string; name: string }): boolean {
  return DRIVER_ROLE_RE.test(`${role.slug} ${role.name}`)
}

/** Vue tournée livreur : rôle livreur explicite (pas tout employé non admin). */
export function isDriverMode(user: AuthUser | null | undefined): boolean {
  if (!user) return false
  if (user.isSuperAdmin) return false
  return user.roles.some(isDriverRole)
}
