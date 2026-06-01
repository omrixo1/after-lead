export const TABLE_PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

export type TablePageSize = (typeof TABLE_PAGE_SIZE_OPTIONS)[number]

const ADMIN_USERS_PAGE_PREFS_KEY = 'afterlead_admin_users_page_prefs_v1'

type StoredPagePrefs = {
  pageSize?: number
}

function readAdminUsersPagePrefs(): StoredPagePrefs {
  try {
    const raw = localStorage.getItem(ADMIN_USERS_PAGE_PREFS_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as StoredPagePrefs
  } catch {
    return {}
  }
}

export function persistAdminUsersPagePrefs(partial: Partial<StoredPagePrefs>): void {
  try {
    const next = { ...readAdminUsersPagePrefs(), ...partial }
    localStorage.setItem(ADMIN_USERS_PAGE_PREFS_KEY, JSON.stringify(next))
  } catch {
    // ignore
  }
}

export function normalizeTablePageSize(raw: unknown, fallback: TablePageSize): TablePageSize {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback
  return (TABLE_PAGE_SIZE_OPTIONS as readonly number[]).includes(raw)
    ? (raw as TablePageSize)
    : fallback
}

export function getStoredAdminUsersPageSize(fallback: TablePageSize = 25): TablePageSize {
  return normalizeTablePageSize(readAdminUsersPagePrefs().pageSize, fallback)
}

export function visiblePageItems(
  totalPages: number,
  currentZeroBased: number,
): Array<number | 'ellipsis'> {
  if (totalPages <= 0) return []
  if (totalPages <= 9) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  const current = currentZeroBased + 1
  const pages = new Set<number>()
  pages.add(1)
  pages.add(totalPages)
  for (let d = -2; d <= 2; d++) {
    const p = current + d
    if (p >= 1 && p <= totalPages) pages.add(p)
  }
  const sorted = [...pages].sort((a, b) => a - b)
  const out: Array<number | 'ellipsis'> = []
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i]! - sorted[i - 1]! > 1) out.push('ellipsis')
    out.push(sorted[i]!)
  }
  return out
}
