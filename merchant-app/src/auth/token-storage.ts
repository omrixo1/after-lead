import type { AuthUser } from '@/auth/types'
import {
  storageGet,
  storagePlainGetEither,
  storagePlainHasInLocal,
  storagePlainRemoveEither,
  storageRemove,
  storageSet,
} from '@/lib/storage'

const LEGACY_ACCESS_KEY = 'erp_access_token'
export const LEGACY_REFRESH_KEY = 'erp_refresh_token'
const LEGACY_USER_KEY = 'erp_auth_user'

/** Access JWT is memory-only (never Web Storage). */
let memoryAccessToken: string | null = null
let rememberMeSession = false

type CachedAuthUser = Pick<
  AuthUser,
  | 'id'
  | 'fullName'
  | 'tenantId'
  | 'tenantName'
  | 'tenantLogo'
  | 'tenantSlug'
  | 'membershipRole'
  | 'roles'
  | 'isSuperAdmin'
  | 'platformRole'
>

function migrateLegacyAccessFromStorage(): void {
  if (memoryAccessToken) return
  const legacy = storagePlainGetEither(LEGACY_ACCESS_KEY)
  if (!legacy) return
  memoryAccessToken = legacy
  rememberMeSession = storagePlainHasInLocal(LEGACY_ACCESS_KEY)
  storagePlainRemoveEither(LEGACY_ACCESS_KEY)
  storagePlainRemoveEither(LEGACY_REFRESH_KEY)
}

migrateLegacyAccessFromStorage()

function slimAuthUser(user: AuthUser): CachedAuthUser {
  return {
    id: user.id,
    fullName: user.fullName,
    tenantId: user.tenantId,
    tenantName: user.tenantName,
    tenantLogo: user.tenantLogo ?? null,
    tenantSlug: user.tenantSlug,
    membershipRole: user.membershipRole,
    roles: user.roles,
    isSuperAdmin: user.isSuperAdmin,
    platformRole: user.platformRole ?? null,
  }
}

function readLegacyAuthUser(): CachedAuthUser | null {
  const raw = storagePlainGetEither(LEGACY_USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as CachedAuthUser
  } catch {
    return null
  }
}

export function getStoredToken(): string | null {
  return memoryAccessToken
}

export function isRememberedSession(): boolean {
  if (rememberMeSession) return true
  return storageGet<CachedAuthUser>('authUser') != null || readLegacyAuthUser() != null
}

/** Web refresh uses the httpOnly cookie — never Web Storage. */
export function getStoredRefreshToken(): string | null {
  return null
}

/** Legacy Web Storage refresh (pre-cookie migration), if still present. */
export function getLegacyWebRefreshToken(): string | null {
  const raw = storagePlainGetEither(LEGACY_REFRESH_KEY)
  return raw && raw.trim().length >= 16 ? raw.trim() : null
}

export function hasLegacyWebRefreshInStorage(): boolean {
  return getLegacyWebRefreshToken() != null
}

/** Removes legacy Web Storage tokens after httpOnly cookie migration. */
export function clearLegacyWebAuthTokensFromStorage(): void {
  storagePlainRemoveEither(LEGACY_ACCESS_KEY)
  storagePlainRemoveEither(LEGACY_REFRESH_KEY)
}

export function setStoredToken(accessToken: string, rememberMe: boolean) {
  memoryAccessToken = accessToken
  rememberMeSession = rememberMe
  storagePlainRemoveEither(LEGACY_ACCESS_KEY)
}

export function setStoredRefreshToken(_refreshToken: string, _rememberMe: boolean) {
  storagePlainRemoveEither(LEGACY_REFRESH_KEY)
}

export function clearStoredToken() {
  memoryAccessToken = null
  rememberMeSession = false
  storagePlainRemoveEither(LEGACY_ACCESS_KEY)
  storagePlainRemoveEither(LEGACY_REFRESH_KEY)
}

export function getStoredAuthUser(): CachedAuthUser | null {
  return storageGet<CachedAuthUser>('authUser') ?? readLegacyAuthUser()
}

/** Hydrate a slim cache row into AuthUser (email/phone filled by /auth/me). */
export function authUserFromCache(cached: CachedAuthUser | null): AuthUser | null {
  if (!cached) return null
  return {
    id: cached.id,
    email: '',
    isSuperAdmin: cached.isSuperAdmin ?? false,
    platformRole: cached.platformRole ?? null,
    tenantId: cached.tenantId,
    tenantName: cached.tenantName,
    tenantLogo: cached.tenantLogo ?? null,
    tenantSlug: cached.tenantSlug,
    membershipRole: cached.membershipRole,
    roles: cached.roles ?? [],
    fullName: cached.fullName,
  }
}

export function setStoredAuthUser(user: AuthUser, rememberMe: boolean) {
  rememberMeSession = rememberMe
  storageSet('authUser', slimAuthUser(user))
  storagePlainRemoveEither(LEGACY_USER_KEY)
}

export function setStoredAuthUserForCurrentSession(user: AuthUser) {
  setStoredAuthUser(user, isRememberedSession())
}

export function clearStoredAuthUser() {
  storageRemove('authUser')
  storagePlainRemoveEither(LEGACY_USER_KEY)
}