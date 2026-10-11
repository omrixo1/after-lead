export type AuthUser = {
  id: string
  email: string
  isSuperAdmin: boolean
  tenantId?: string
  fullName?: string
  roles: { id: string; slug: string; name: string }[]
}

export type LoginResponse = {
  access_token: string
  user: AuthUser
}

export type PlatformUser = {
  id: string
  email: string
  fullName: string | null
  phone: string | null
  isSuperAdmin: boolean
  tenantId: string | null
  tenant: { id: string; name: string; slug: string } | null
  activeSessionCount: number
  lastLoginAt: string | null
  createdAt: string
}

export type TenantWalletTransaction = {
  id: string
  type: string
  typeLabel: string
  direction: 'CREDIT' | 'DEBIT'
  amountTnd: number
  balanceAfterTnd: number
  note: string | null
  createdAt: string
  createdBy: { id: string; email: string; fullName: string | null } | null
}

export type PlatformUserWalletDetail = {
  userId: string
  userEmail: string
  userFullName: string | null
  tenant: { id: string; name: string; slug: string } | null
  balanceTnd: number | null
  currency: string
  canManage: boolean
  message: string | null
  transactions: TenantWalletTransaction[]
}

/** @deprecated Alias */
export type PlatformUserWalletSummary = PlatformUserWalletDetail

export type AdminOverview = {
  tenantCount: number
  userCount: number
  superAdminCount: number
  tenants: { id: string; name: string; slug: string; createdAt: string }[]
  recentUsers: {
    id: string
    email: string
    fullName: string | null
    isSuperAdmin: boolean
    tenant: { id: string; name: string; slug: string } | null
    createdAt: string
  }[]
}

const TOKEN_KEY = 'afterlead_admin_token'
const USER_KEY = 'afterlead_admin_user'
const LEGACY_TOKEN_KEY = 'afterlead_owner_token'
const LEGACY_USER_KEY = 'afterlead_owner_user'

function migrateLegacyStorage() {
  try {
    if (!localStorage.getItem(TOKEN_KEY) && localStorage.getItem(LEGACY_TOKEN_KEY)) {
      localStorage.setItem(TOKEN_KEY, localStorage.getItem(LEGACY_TOKEN_KEY)!)
      localStorage.removeItem(LEGACY_TOKEN_KEY)
    }
    if (!localStorage.getItem(USER_KEY) && localStorage.getItem(LEGACY_USER_KEY)) {
      localStorage.setItem(USER_KEY, localStorage.getItem(LEGACY_USER_KEY)!)
      localStorage.removeItem(LEGACY_USER_KEY)
    }
  } catch {
    // navigation privée / quota
  }
}

migrateLegacyStorage()

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function getStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as AuthUser
  } catch {
    return null
  }
}

export function setStoredSession(token: string, user: AuthUser) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function clearStoredSession() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}
