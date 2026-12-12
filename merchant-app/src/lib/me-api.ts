import type { AuthUser } from '@/auth/types'
import { apiFetch } from '@/lib/api'
import { queryKeys, type QueryScope } from '@/lib/query-keys'

/** One shared copy of the user's preferences (locale, appearance, nav groups, brand filter). */
export const USER_PREFERENCES_STALE_MS = 10 * 60 * 1000

export const userPreferencesQueryKey = ['users', 'me', 'preferences'] as const

export type ClientPrefs = {
  orderColumns?: Record<string, string[]>
  kpiPeriod?: 'today' | '7d' | '30d' | 'month'
  sidebarCollapsed?: boolean
  savedViews?: Array<{ id: string; name: string; filters: Record<string, unknown> }>
  activityViews?: Array<{ id: string; name: string; filters: Record<string, unknown> }>
  orderTabs?: { pinned: string[]; order: string[] }
}

export type UserPreferences = {
  weeklyDigest: boolean
  securityAlerts: boolean
  locale: string
  timezone: string
  fontScale: 'small' | 'normal' | 'large'
  cardDensity: 'compact' | 'comfortable'
  sidebarSize: 'small' | 'normal' | 'wide'
  contentWidth: 'compact' | 'wide' | 'full'
  /** Apparence personnelle (objet partiel assaini, clés absentes = héritées). */
  appearance: Record<string, unknown>
  /** Groupes de navigation ouverts/repliés (id → booléen, absent = ouvert). */
  navState: Record<string, boolean>
  /** Colonnes commandes, KPI, sidebar, vues enregistrées, onglets (profil utilisateur). */
  clientPrefs: ClientPrefs
  /** False when the DB column is not applied yet — do not PATCH clientPrefs. */
  clientPrefsEnabled: boolean
  /** Filtre marque global (null = toutes les marques). */
  selectedBoutiqueId: string | null
}

export type SessionRow = {
  id: string
  createdAt: string
  userAgent: string | null
  ip: string | null
  current: boolean
  clientKind: 'web' | 'mobile' | string
  deviceModel: string | null
  appVersion: string | null
  lastSeenAt: string | null
}

/** Raw request: only for a `useQuery` queryFn on `userPreferencesQueryKey` (never nest `getPreferences` in it). */
export function fetchPreferences(token: string) {
  return apiFetch<UserPreferences>('/users/me/preferences', { token })
}

/** Concurrent callers share one request; later ones reuse it for 10 min (memory only, wiped on logout). */
export async function getPreferences(token: string) {
  // Resolved at call time: query-client → cache-lifecycle → appearance-sync → me-api would cycle.
  const { queryClient } = await import('@/lib/query-client')
  return queryClient.fetchQuery({
    queryKey: userPreferencesQueryKey,
    queryFn: () => fetchPreferences(token),
    staleTime: USER_PREFERENCES_STALE_MS,
  })
}

export async function patchPreferences(token: string, patch: Partial<UserPreferences>) {
  const next = await apiFetch<UserPreferences>('/users/me/preferences', {
    method: 'PATCH',
    body: JSON.stringify(patch),
    token,
  })
  const { queryClient } = await import('@/lib/query-client')
  queryClient.setQueryData(userPreferencesQueryKey, next)
  return next
}

export function getWorkspaceAppearance(token: string) {
  return apiFetch<{ appearance: Record<string, unknown> }>('/users/me/workspace-appearance', {
    token,
  })
}

export function patchWorkspaceAppearance(
  token: string,
  appearance: Record<string, unknown>,
) {
  return apiFetch<{ appearance: Record<string, unknown> }>('/users/me/workspace-appearance', {
    method: 'PATCH',
    body: JSON.stringify({ appearance }),
    token,
  })
}

export type SidebarModules = {
  analytics: boolean
  finance: boolean
  orders: boolean
  products: boolean
  procurement: boolean
  pos: boolean
}

export function getSidebarModules(token: string) {
  return apiFetch<{ modules: SidebarModules }>('/users/me/sidebar-modules', { token })
}

export function patchSidebarModules(token: string, modules: SidebarModules) {
  return apiFetch<{ modules: SidebarModules }>('/users/me/sidebar-modules', {
    method: 'PATCH',
    body: JSON.stringify({ modules }),
    token,
  })
}

export function patchEmail(token: string, email: string, currentPassword: string) {
  return apiFetch<AuthUser>('/users/me/email', {
    method: 'PATCH',
    body: JSON.stringify({ email, currentPassword }),
    token,
  })
}

export function patchProfile(
  token: string,
  body: Partial<{ email: string; fullName: string }> & { currentPassword: string },
) {
  return apiFetch<AuthUser>('/users/me/profile', {
    method: 'PATCH',
    body: JSON.stringify(body),
    token,
  })
}

export function patchPassword(token: string, currentPassword: string, newPassword: string) {
  return apiFetch<{ ok: true }>('/users/me/password', {
    method: 'PATCH',
    body: JSON.stringify({ currentPassword, newPassword }),
    token,
  })
}

/* ------------------------- Mon compte ------------------------- */

export type AccountView = {
  id: string
  email: string
  pendingEmail: string | null
  fullName: string
  phone: string
  jobTitle: string
  avatarDataUrl: string | null
  status: string
  accountCreatedAt: string
  locale: string
  membershipRole: string | null
  teams: Array<{ id: string; name: string }>
  memberSince: string | null
  tenantName: string | null
}

export const USER_ACCOUNT_STALE_MS = 5 * 60_000

/** Raw GET — use `useAccountQuery` / `ensureAccount` (never bare in effects). */
export function fetchAccount(token: string) {
  return apiFetch<AccountView>('/users/me/account', { token })
}

/** @deprecated Prefer `ensureAccount(token, scope)` or `useAccountQuery`. */
export function getAccount(token: string) {
  return fetchAccount(token)
}

export async function ensureAccount(token: string, scope: QueryScope) {
  const { queryClient } = await import('@/lib/query-client')
  return queryClient.fetchQuery({
    queryKey: queryKeys.me.account(scope),
    queryFn: () => fetchAccount(token),
    staleTime: USER_ACCOUNT_STALE_MS,
  })
}

export async function invalidateAccountQuery(scope: QueryScope) {
  const { queryClient } = await import('@/lib/query-client')
  await queryClient.invalidateQueries({ queryKey: queryKeys.me.account(scope) })
}

export function setAccountQueryData(scope: QueryScope, data: AccountView) {
  void import('@/lib/query-client').then(({ queryClient }) => {
    queryClient.setQueryData(queryKeys.me.account(scope), data)
  })
}

export function updateAccountProfile(
  token: string,
  body: { fullName?: string; phone?: string; jobTitle?: string },
) {
  return apiFetch<AccountView>('/users/me/account/profile', {
    method: 'PATCH',
    body: JSON.stringify(body),
    token,
  })
}

export function updateAvatar(token: string, avatarDataUrl: string | null) {
  return apiFetch<{ avatarDataUrl: string | null }>('/users/me/account/avatar', {
    method: 'PATCH',
    body: JSON.stringify({ avatarDataUrl }),
    token,
  })
}

export function requestEmailChange(token: string, newEmail: string, currentPassword: string) {
  return apiFetch<{ pendingEmail: string; emailSent: boolean }>('/users/me/account/email/request', {
    method: 'POST',
    body: JSON.stringify({ newEmail, currentPassword }),
    token,
  })
}

export function confirmEmailChange(tokenValue: string) {
  return apiFetch<{ email: string }>('/users/me/account/email/confirm', {
    method: 'POST',
    body: JSON.stringify({ token: tokenValue }),
  })
}

export function changeAccountPassword(
  token: string,
  body: { currentPassword: string; newPassword: string; keepCurrentSession?: boolean },
) {
  return apiFetch<{ ok: true; revokedSessions: number }>('/users/me/account/password', {
    method: 'POST',
    body: JSON.stringify(body),
    token,
  })
}

/* --------------------------- Sécurité --------------------------- */

export type TotpStatus = {
  enabled: boolean
  verifiedAt: string | null
  backupCodesRemaining: number
}

export function getTotpStatus(token: string) {
  return apiFetch<TotpStatus>('/users/me/security/totp', { token })
}

export function beginTotpSetup(token: string) {
  return apiFetch<{ secret: string; otpauthUrl: string; qrSvg: string; enabled: boolean }>(
    '/users/me/security/totp/begin',
    { method: 'POST', body: JSON.stringify({}), token },
  )
}

export function enableTotp(token: string, code: string) {
  return apiFetch<{ enabled: boolean; backupCodes: string[] }>('/users/me/security/totp/enable', {
    method: 'POST',
    body: JSON.stringify({ code }),
    token,
  })
}

export function disableTotp(token: string, password: string, code: string) {
  return apiFetch<{ enabled: boolean }>('/users/me/security/totp/disable', {
    method: 'POST',
    body: JSON.stringify({ password, code }),
    token,
  })
}

export function regenerateBackupCodes(token: string, code: string) {
  return apiFetch<{ backupCodes: string[] }>('/users/me/security/totp/backup-codes', {
    method: 'POST',
    body: JSON.stringify({ code }),
    token,
  })
}

export type LoginHistoryRow = {
  id: string
  success: boolean
  suspicious: boolean
  ip: string | null
  userAgent: string | null
  createdAt: string
}

export function getLoginHistory(token: string) {
  return apiFetch<LoginHistoryRow[]>('/users/me/security/login-history', { token })
}

export type WorkspaceSecurity = {
  requireTwoFactorForAdmins: boolean
  singleSessionPerUser: boolean
}

export function getWorkspaceSecurity(token: string) {
  return apiFetch<WorkspaceSecurity>('/users/me/security/workspace', {
    token,
  })
}

export function updateWorkspaceSecurity(token: string, patch: Partial<WorkspaceSecurity>) {
  return apiFetch<WorkspaceSecurity>('/users/me/security/workspace', {
    method: 'PATCH',
    body: JSON.stringify(patch),
    token,
  })
}

export function leaveWorkspace(token: string) {
  return apiFetch<{ ok: true }>('/users/me/workspace/leave', {
    method: 'POST',
    body: JSON.stringify({}),
    token,
  })
}

export function transferOwnership(token: string, targetUserId: string) {
  return apiFetch<{ ok: true }>('/users/me/workspace/transfer-ownership', {
    method: 'POST',
    body: JSON.stringify({ targetUserId }),
    token,
  })
}

/* ------------------------- Notifications ------------------------ */

export type NotificationPrefsMap = Record<string, { inApp: boolean; email: boolean }>

export function getNotificationPreferences(token: string) {
  return apiFetch<{ notifications: NotificationPrefsMap }>(
    '/users/me/notification-preferences',
    { token },
  )
}

export function updateNotificationPreferences(token: string, notifications: NotificationPrefsMap) {
  return apiFetch<{ notifications: NotificationPrefsMap }>('/users/me/notification-preferences', {
    method: 'PATCH',
    body: JSON.stringify({ notifications }),
    token,
  })
}

export function getSessions(token: string) {
  return apiFetch<SessionRow[]>('/users/me/sessions', { token })
}

export function revokeSession(token: string, sessionId: string) {
  return apiFetch<void>(`/users/me/sessions/${sessionId}`, {
    method: 'DELETE',
    token,
  })
}

export function revokeOtherSessions(token: string) {
  return apiFetch<void>('/users/me/sessions/others', {
    method: 'DELETE',
    token,
  })
}
