// i18n-ignore-file — in-memory demo fixtures for app-access linking, not UI chrome.
import type {
  HrAppAccess,
  HrAppAccessRole,
  HrEmployee,
  HrEmployeeActivityEntry,
  HrEmployeeActivityKind,
  HrLinkableMember,
} from '@/lib/hr-types'
import { HrAccessError } from '@/lib/hr-types'

const id = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}`

export const HR_MOCK_OTHER_COMPANY_EMAIL = 'taken@other.test'

export const emptyAppAccess = (): HrAppAccess => ({
  state: 'NONE',
  userId: null,
  membershipId: null,
  fullName: null,
  email: null,
  avatarUrl: null,
  role: null,
  allBrands: true,
  boutiqueIds: [],
  boutiqueLabels: [],
  lastActiveAt: null,
  invitedAt: null,
  invitationId: null,
  disabledAt: null,
})

export type MockDirectoryMember = HrLinkableMember & {
  /** When set, this member is already linked to that employee. */
  linkedEmployeeId: string | null
  disabledAt: string | null
}

function hoursAgo(h: number) {
  return new Date(Date.now() - h * 3_600_000).toISOString()
}

export function seedMockDirectory(): MockDirectoryMember[] {
  return [
    {
      userId: 'user_sara',
      membershipId: 'mem_sara',
      fullName: 'Sara Ben Ali',
      email: 'sara@vea.test',
      avatarUrl: null,
      role: 'AGENT',
      allBrands: true,
      boutiqueIds: [],
      boutiqueLabels: [],
      lastActiveAt: hoursAgo(2),
      linkedEmployeeId: 'emp_sara',
      disabledAt: null,
    },
    {
      userId: 'user_karim',
      membershipId: 'mem_karim',
      fullName: 'Karim Trabelsi',
      email: 'karim@vea.test',
      avatarUrl: null,
      role: 'AGENT',
      allBrands: false,
      boutiqueIds: ['boutique_vea', 'boutique_demo'],
      boutiqueLabels: ['Vea Store', 'Demo Shop'],
      lastActiveAt: hoursAgo(26),
      linkedEmployeeId: 'emp_karim',
      disabledAt: null,
    },
    {
      userId: 'user_amine',
      membershipId: 'mem_amine',
      fullName: 'Amine Gharbi',
      email: 'amine@vea.test',
      avatarUrl: null,
      role: 'COURIER',
      allBrands: true,
      boutiqueIds: [],
      boutiqueLabels: [],
      lastActiveAt: hoursAgo(5),
      linkedEmployeeId: 'emp_amine',
      disabledAt: null,
    },
    {
      userId: 'user_hedi',
      membershipId: 'mem_hedi',
      fullName: 'Hedi Khelifi',
      email: 'hedi@vea.test',
      avatarUrl: null,
      role: 'TENANT_ADMIN',
      allBrands: true,
      boutiqueIds: [],
      boutiqueLabels: [],
      lastActiveAt: hoursAgo(1),
      linkedEmployeeId: null,
      disabledAt: null,
    },
    {
      userId: 'user_rim',
      membershipId: 'mem_rim',
      fullName: 'Rim Chaabane',
      email: 'rim@vea.test',
      avatarUrl: null,
      role: 'PREPARATEUR',
      allBrands: false,
      boutiqueIds: ['boutique_vea'],
      boutiqueLabels: ['Vea Store'],
      lastActiveAt: hoursAgo(12),
      linkedEmployeeId: null,
      disabledAt: null,
    },
    {
      userId: 'user_disabled',
      membershipId: 'mem_disabled',
      fullName: 'Sami Disabled',
      email: 'sami@vea.test',
      avatarUrl: null,
      role: 'AGENT',
      allBrands: true,
      boutiqueIds: [],
      boutiqueLabels: [],
      lastActiveAt: hoursAgo(72),
      linkedEmployeeId: null,
      disabledAt: hoursAgo(48),
    },
  ]
}

export function accessFromMember(m: MockDirectoryMember, state: HrAppAccess['state']): HrAppAccess {
  return {
    state,
    userId: m.userId,
    membershipId: m.membershipId,
    fullName: m.fullName,
    email: m.email,
    avatarUrl: m.avatarUrl,
    role: m.role,
    allBrands: m.role === 'OWNER' || m.role === 'TENANT_ADMIN' ? true : m.allBrands,
    boutiqueIds: [...m.boutiqueIds],
    boutiqueLabels: [...m.boutiqueLabels],
    lastActiveAt: m.lastActiveAt,
    invitedAt: null,
    invitationId: null,
    disabledAt: state === 'DISABLED' ? m.disabledAt ?? new Date().toISOString() : null,
  }
}

export function applySeedAppAccess(employees: HrEmployee[], directory: MockDirectoryMember[]) {
  const byUser = new Map(directory.map((m) => [m.userId, m]))
  for (const e of employees) {
    e.appAccess = emptyAppAccess()
    e.activityLog = e.activityLog ?? []
    if (!e.userId) continue
    const m = byUser.get(e.userId)
    if (!m) continue
    e.appAccess = accessFromMember(m, 'LINKED')
  }
}

export function pushActivity(
  employee: HrEmployee,
  kind: HrEmployeeActivityKind,
  meta?: Record<string, string | number>,
  actorName = 'Vous',
): void {
  const entry: HrEmployeeActivityEntry = {
    id: id('act'),
    at: new Date().toISOString(),
    kind,
    actorName,
    meta,
  }
  employee.activityLog = [entry, ...employee.activityLog]
}

export function assertEmailNotOtherCompany(email: string) {
  const normalized = email.trim().toLowerCase()
  if (normalized === HR_MOCK_OTHER_COMPANY_EMAIL) {
    throw new HrAccessError(
      'team.belongsToOtherCompany',
      'Ce compte appartient déjà à une autre entreprise. Utilisez un autre numéro ou e-mail.',
    )
  }
}

export function roleLabel(role: HrAppAccessRole): string {
  switch (role) {
    case 'OWNER':
      return 'OWNER'
    case 'TENANT_ADMIN':
      return 'TENANT_ADMIN'
    case 'AGENT':
      return 'AGENT'
    case 'PREPARATEUR':
      return 'PREPARATEUR'
    case 'COURIER':
      return 'COURIER'
  }
}

export function boutiqueLabelsFor(
  allBrands: boolean,
  boutiqueIds: string[],
  catalog: Array<{ id: string; name: string }>,
): string[] {
  if (allBrands) return []
  return boutiqueIds
    .map((bid) => catalog.find((c) => c.id === bid)?.name ?? bid)
    .filter(Boolean)
}

/** Demo boutique catalog when channel options are unavailable. */
export const HR_MOCK_BOUTIQUES = [
  { id: 'boutique_vea', name: 'Vea Store' },
  { id: 'boutique_demo', name: 'Demo Shop' },
]
