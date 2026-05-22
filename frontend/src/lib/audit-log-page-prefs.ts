/** Préférences UI Historique des actions (localStorage) — mêmes pas que la page Confirmation. */

export const AUDIT_LOG_PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

export type AuditLogPageSize = (typeof AUDIT_LOG_PAGE_SIZE_OPTIONS)[number]

const STORAGE_KEY = 'erp_audit_log_page_prefs_v1'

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

export function persistAuditLogPagePrefs(partial: Partial<Stored>): void {
  try {
    const next = { ...read(), ...partial }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore
  }
}

export function normalizeAuditLogPageSize(
  raw: unknown,
  fallback: AuditLogPageSize,
): AuditLogPageSize {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback
  return (AUDIT_LOG_PAGE_SIZE_OPTIONS as readonly number[]).includes(raw)
    ? (raw as AuditLogPageSize)
    : fallback
}

export function getStoredAuditLogPageSize(fallback: AuditLogPageSize = 25): AuditLogPageSize {
  return normalizeAuditLogPageSize(read().pageSize, fallback)
}
