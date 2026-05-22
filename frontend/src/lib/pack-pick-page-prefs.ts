export const PACK_PICK_PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

export type PackPickPageSize = (typeof PACK_PICK_PAGE_SIZE_OPTIONS)[number]

const STORAGE_KEY = 'erp_pack_pick_page_prefs_v1'

type Stored = {
  pageSize?: number
}

function read(): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as Stored
  } catch {
    return {}
  }
}

export function persistPackPickPagePrefs(partial: Partial<Stored>): void {
  try {
    const next = { ...read(), ...partial }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore
  }
}

export function normalizePackPickPageSize(
  raw: unknown,
  fallback: PackPickPageSize,
): PackPickPageSize {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback
  return (PACK_PICK_PAGE_SIZE_OPTIONS as readonly number[]).includes(raw)
    ? (raw as PackPickPageSize)
    : fallback
}

export function getStoredPackPickPageSize(fallback: PackPickPageSize = 25): PackPickPageSize {
  return normalizePackPickPageSize(read().pageSize, fallback)
}

export function packPickVisiblePageItems(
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
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('ellipsis')
    out.push(sorted[i])
  }
  return out
}
