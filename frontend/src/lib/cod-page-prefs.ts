/** Préférences UI page Confirmation (localStorage). */

export const COD_PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

export type CodPageSize = (typeof COD_PAGE_SIZE_OPTIONS)[number]

const STORAGE_KEY = 'erp_cod_page_prefs_v1'

type Stored = {
  pageSize?: number
}

let prefsCache: Stored | undefined

function read(): Stored {
  if (prefsCache) return prefsCache
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    prefsCache = raw ? (JSON.parse(raw) as Stored) : {}
  } catch {
    prefsCache = {}
  }
  return prefsCache
}

export function loadCodPagePrefs(): Stored {
  return read()
}

export function persistCodPagePrefs(partial: Partial<Stored>): void {
  try {
    const next = { ...read(), ...partial }
    prefsCache = next
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore quota / private mode
  }
}

export function normalizeCodPageSize(
  raw: unknown,
  fallback: CodPageSize,
): CodPageSize {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback
  return (COD_PAGE_SIZE_OPTIONS as readonly number[]).includes(raw)
    ? (raw as CodPageSize)
    : fallback
}

export function getStoredCodPageSize(fallback: CodPageSize = 25): CodPageSize {
  return normalizeCodPageSize(read().pageSize, fallback)
}
