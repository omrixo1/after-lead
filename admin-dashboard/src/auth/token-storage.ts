/** Clé partagée : localStorage si « se souvenir », sinon sessionStorage uniquement */
const STORAGE_KEY = 'erp_admin_access_token'
const REFRESH_KEY = 'erp_admin_refresh_token'
const USER_KEY = 'erp_admin_auth_user'

type CachedAuthUser = {
  id: string
  email: string
  isSuperAdmin: boolean
  roles: Array<{ id: string; slug: string; name: string }>
  fullName?: string
  phone?: string
  sessionId?: string
}

export function getStoredToken(): string | null {
  return localStorage.getItem(STORAGE_KEY) ?? sessionStorage.getItem(STORAGE_KEY)
}

export function isRememberedSession(): boolean {
  return localStorage.getItem(STORAGE_KEY) !== null
}

export function getStoredRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_KEY) ?? sessionStorage.getItem(REFRESH_KEY)
}

export function setStoredToken(accessToken: string, rememberMe: boolean) {
  if (rememberMe) {
    localStorage.setItem(STORAGE_KEY, accessToken)
    sessionStorage.removeItem(STORAGE_KEY)
  } else {
    sessionStorage.setItem(STORAGE_KEY, accessToken)
    localStorage.removeItem(STORAGE_KEY)
  }
}

export function setStoredRefreshToken(refreshToken: string, rememberMe: boolean) {
  if (rememberMe) {
    localStorage.setItem(REFRESH_KEY, refreshToken)
    sessionStorage.removeItem(REFRESH_KEY)
  } else {
    sessionStorage.setItem(REFRESH_KEY, refreshToken)
    localStorage.removeItem(REFRESH_KEY)
  }
}

export function clearStoredToken() {
  localStorage.removeItem(STORAGE_KEY)
  sessionStorage.removeItem(STORAGE_KEY)
  localStorage.removeItem(REFRESH_KEY)
  sessionStorage.removeItem(REFRESH_KEY)
}

export function getStoredAuthUser(): CachedAuthUser | null {
  const raw = localStorage.getItem(USER_KEY) ?? sessionStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as CachedAuthUser
  } catch {
    return null
  }
}

export function setStoredAuthUser(user: CachedAuthUser, rememberMe: boolean) {
  const payload = JSON.stringify(user)
  if (rememberMe) {
    localStorage.setItem(USER_KEY, payload)
    sessionStorage.removeItem(USER_KEY)
  } else {
    sessionStorage.setItem(USER_KEY, payload)
    localStorage.removeItem(USER_KEY)
  }
}

export function setStoredAuthUserForCurrentSession(user: CachedAuthUser) {
  setStoredAuthUser(user, isRememberedSession())
}

export function clearStoredAuthUser() {
  localStorage.removeItem(USER_KEY)
  sessionStorage.removeItem(USER_KEY)
}
