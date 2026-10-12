import type { MessageKey } from '@/lib/i18n'

export type StaffRoleId = string

export type StaffRole = {
  id: string
  name: string
  hint: string
  pages: TeamPageId[]
  nameKey: MessageKey | null
  hintKey: MessageKey | null
}

export type TeamPageId =
  | 'orders.list'
  | 'orders.confirmation'
  | 'orders.returns'
  | 'orders.manifests'
  | 'products.list'
  | 'apps.list'
  | 'settings.account'
  | 'settings.company'
  | 'settings.orders'
  | 'settings.confirmation'
  | 'settings.admins'
  | 'settings.audit'

const LEGACY_PAGES: TeamPageId[] = [
  'orders.list',
  'orders.confirmation',
  'orders.returns',
  'orders.manifests',
  'settings.account',
  'settings.company',
  'settings.orders',
  'settings.confirmation',
  'settings.admins',
  'settings.audit',
]

function withNewPages(builtin: TeamPageId[], stored: TeamPageId[]): TeamPageId[] {
  if (!LEGACY_PAGES.every((id) => stored.includes(id))) return stored
  const extra = builtin.filter((id) => !stored.includes(id))
  return extra.length > 0 ? [...stored, ...extra] : stored
}

export const TEAM_GROUPS: Array<{ id: 'orders' | 'products' | 'apps' | 'settings'; key: MessageKey; pages: Array<{ id: TeamPageId; key: MessageKey }> }> = [
  {
    id: 'orders',
    key: 'team.group.orders',
    pages: [
      { id: 'orders.list', key: 'team.ordersList' },
      { id: 'orders.confirmation', key: 'nav.orders.confirmation' },
      { id: 'orders.returns', key: 'nav.orders.returns' },
      { id: 'orders.manifests', key: 'nav.orders.manifests' },
    ],
  },
  {
    id: 'products',
    key: 'team.group.products',
    pages: [{ id: 'products.list', key: 'team.productsList' }],
  },
  {
    id: 'apps',
    key: 'team.group.apps',
    pages: [{ id: 'apps.list', key: 'team.appsList' }],
  },
  {
    id: 'settings',
    key: 'team.group.settings',
    pages: [
      { id: 'settings.account', key: 'settings.nav.account' },
      { id: 'settings.company', key: 'settings.nav.company' },
      { id: 'settings.orders', key: 'team.orderCycle' },
      { id: 'settings.confirmation', key: 'team.confirmationSettings' },
      { id: 'settings.admins', key: 'nav.admins' },
      { id: 'settings.audit', key: 'nav.audit' },
    ],
  },
]

const ALL_PAGES: TeamPageId[] = TEAM_GROUPS.flatMap((group) => group.pages.map((page) => page.id))
const ORDER_PAGES: TeamPageId[] = ['orders.list', 'orders.confirmation', 'orders.returns', 'orders.manifests']

const BUILTIN_ROLES: StaffRole[] = [
  { id: 'manager', name: '', hint: '', pages: ALL_PAGES, nameKey: 'staff.manager', hintKey: 'staff.managerHint' },
  { id: 'livreur', name: '', hint: '', pages: [], nameKey: 'staff.livreur', hintKey: 'staff.livreurHint' },
  { id: 'magasinier', name: '', hint: '', pages: ['products.list'], nameKey: 'staff.magasinier', hintKey: 'staff.magasinierHint' },
  { id: 'service-client', name: '', hint: '', pages: ['orders.list', 'orders.confirmation', 'orders.returns'], nameKey: 'staff.serviceClient', hintKey: 'staff.serviceClientHint' },
  { id: 'superviseur', name: '', hint: '', pages: ORDER_PAGES, nameKey: 'staff.supervisor', hintKey: 'staff.supervisorHint' },
  { id: 'caissier', name: '', hint: '', pages: [], nameKey: 'staff.caissier', hintKey: 'staff.caissierHint' },
]

const ROLES_KEY = 'erp-staff-roles'
const roleListeners = new Set<() => void>()
let rolesCache = readRoles()

export type TeamProfile = {
  role: StaffRoleId
  pages: TeamPageId[]
  phone: string
  firstName: string
  lastName: string
  gender: '' | 'homme' | 'femme'
  position: string
  address: string
}

const STORAGE_KEY = 'erp-team-profiles'
const listeners = new Set<() => void>()
let cache: Record<string, TeamProfile> = readStored()

function knownRole(value: string): string | null {
  if (value === 'administrateur') return rolesCache.some((role) => role.id === 'manager') ? 'manager' : null
  if (value === 'supervisor') return rolesCache.some((role) => role.id === 'superviseur') ? 'superviseur' : null
  return rolesCache.some((role) => role.id === value) ? value : null
}

function fallbackRoleId() {
  return rolesCache.find((role) => role.id === 'manager')?.id ?? rolesCache[0]?.id ?? 'manager'
}

function isPage(value: string): value is TeamPageId {
  return (ALL_PAGES as string[]).includes(value)
}

function blank(role: string): TeamProfile {
  return {
    role,
    pages: defaultPages(role),
    phone: '',
    firstName: '',
    lastName: '',
    gender: '',
    position: '',
    address: '',
  }
}

function readStored(): Record<string, TeamProfile> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : {}
    const next: Record<string, TeamProfile> = {}
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [key, value] of Object.entries(parsed)) {
        if (!value || typeof value !== 'object') continue
        const row = value as Partial<TeamProfile>
        const role = typeof row.role === 'string' ? knownRole(row.role) : null
        if (!role) continue
        next[key] = {
          ...blank(role),
          ...row,
          role,
          pages: Array.isArray(row.pages) ? withNewPages(defaultPages(role), row.pages.filter(isPage)) : defaultPages(role),
          gender: row.gender === 'homme' || row.gender === 'femme' ? row.gender : '',
        }
      }
    }
    const legacy = localStorage.getItem('erp-admin-roles')
    if (legacy) {
      const old = JSON.parse(legacy) as unknown
      if (old && typeof old === 'object' && !Array.isArray(old)) {
        for (const [key, value] of Object.entries(old)) {
          if (next[key] || typeof value !== 'string') continue
          const role = knownRole(value)
          if (role) next[key] = blank(role)
        }
      }
    }
    return next
  } catch {
    return {}
  }
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cache))
  listeners.forEach((listener) => listener())
}

export function getTeamProfiles() {
  return cache
}

export function subscribeTeamProfiles(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function defaultPages(role: string): TeamPageId[] {
  const found = rolesCache.find((item) => item.id === role)
  return found ? [...found.pages] : []
}

export function getStaffRoles() {
  return rolesCache
}

export function subscribeStaffRoles(listener: () => void) {
  roleListeners.add(listener)
  return () => roleListeners.delete(listener)
}

export function roleName(role: StaffRole, translate: (key: MessageKey) => string) {
  return role.name.trim() || (role.nameKey ? translate(role.nameKey) : role.id)
}

export function roleHintText(role: StaffRole, translate: (key: MessageKey) => string) {
  return role.hint.trim() || (role.hintKey ? translate(role.hintKey) : '')
}

export function addStaffRole(name: string, hint: string, pages: TeamPageId[] = []) {
  const role: StaffRole = {
    id: `r-${crypto.randomUUID().slice(0, 8)}`,
    name: name.trim(),
    hint: hint.trim(),
    pages: pages.filter(isPage),
    nameKey: null,
    hintKey: null,
  }
  rolesCache = [...rolesCache, role]
  persistRoles()
  return role
}

export function updateStaffRole(id: string, patch: { name: string; hint: string; pages: TeamPageId[] }) {
  rolesCache = rolesCache.map((role) =>
    role.id === id ? { ...role, name: patch.name, hint: patch.hint, pages: patch.pages.filter(isPage) } : role,
  )
  persistRoles()
}

export function deleteStaffRole(id: string) {
  if (rolesCache.length <= 1 || !rolesCache.some((role) => role.id === id)) return false
  const fallback = rolesCache.find((role) => role.id !== id && role.id === 'manager')?.id
    ?? rolesCache.find((role) => role.id !== id)?.id
    ?? 'manager'
  rolesCache = rolesCache.filter((role) => role.id !== id)
  let moved = false
  const next: Record<string, TeamProfile> = {}
  for (const [key, profile] of Object.entries(cache)) {
    if (profile.role === id) {
      next[key] = { ...profile, role: fallback }
      moved = true
    } else {
      next[key] = profile
    }
  }
  persistRoles()
  if (moved) {
    cache = next
    persist()
  }
  return true
}

function readRoles(): StaffRole[] {
  try {
    const raw = localStorage.getItem(ROLES_KEY)
    if (!raw) return BUILTIN_ROLES.map((role) => ({ ...role, pages: [...role.pages] }))
    const parsed = JSON.parse(raw) as { roles?: unknown; removed?: unknown }
    const removed = new Set(Array.isArray(parsed.removed) ? parsed.removed.filter((id): id is string => typeof id === 'string') : [])
    const saved = Array.isArray(parsed.roles) ? parsed.roles.filter(isStoredRole) : []
    const byId = new Map(saved.map((role) => [role.id, role]))
    const builtins = BUILTIN_ROLES.filter((role) => !removed.has(role.id)).map((role) => {
      const over = byId.get(role.id)
      if (!over) return { ...role, pages: [...role.pages] }
      return {
        ...role,
        name: over.name,
        hint: over.hint,
        pages: withNewPages(role.pages, over.pages.filter(isPage)),
      }
    })
    const custom = saved
      .filter((role) => !BUILTIN_ROLES.some((builtin) => builtin.id === role.id))
      .map((role) => ({ ...role, nameKey: null, hintKey: null, pages: role.pages.filter(isPage) }))
    const list = [...builtins, ...custom]
    return list.length > 0 ? list : BUILTIN_ROLES.map((role) => ({ ...role, pages: [...role.pages] }))
  } catch {
    return BUILTIN_ROLES.map((role) => ({ ...role, pages: [...role.pages] }))
  }
}

function isStoredRole(value: unknown): value is { id: string; name: string; hint: string; pages: string[] } {
  if (!value || typeof value !== 'object') return false
  const row = value as { id?: unknown; name?: unknown; hint?: unknown; pages?: unknown }
  return typeof row.id === 'string' && typeof row.name === 'string' && typeof row.hint === 'string' && Array.isArray(row.pages)
}

function persistRoles() {
  const removed = BUILTIN_ROLES.map((role) => role.id).filter((id) => !rolesCache.some((role) => role.id === id))
  localStorage.setItem(ROLES_KEY, JSON.stringify({
    roles: rolesCache.map((role) => ({ id: role.id, name: role.name, hint: role.hint, pages: role.pages })),
    removed,
  }))
  roleListeners.forEach((listener) => listener())
}

export function profileOf(userId: string, email: string): TeamProfile {
  const row = cache[userId] ?? cache[`email:${email.toLowerCase()}`]
  if (!row) return { ...blank(fallbackRoleId()), pages: [...ALL_PAGES] }
  if (!rolesCache.some((role) => role.id === row.role)) return { ...row, role: fallbackRoleId() }
  return row
}

export function pagesFor(userId: string | undefined): TeamPageId[] {
  if (!userId) return ALL_PAGES
  return cache[userId]?.pages ?? ALL_PAGES
}

export function canSeePage(userId: string | undefined, pageId: TeamPageId) {
  return pagesFor(userId).includes(pageId)
}

export function saveTeamProfile(key: string, profile: TeamProfile) {
  cache = { ...cache, [key]: { ...profile, pages: profile.pages.filter(isPage) } }
  persist()
}

export function saveInviteProfile(email: string, profile: TeamProfile) {
  saveTeamProfile(`email:${email.trim().toLowerCase()}`, profile)
}
