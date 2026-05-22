import { OFFICE_AUTOMATIC_TEXT } from '@/components/idea-dump/idea-dump-office-colors'

export const RECENT_OFFICE_COLORS_LIMIT = 10

export type OfficeColorKind = 'text' | 'highlight'

type RecentColorsStore = Record<OfficeColorKind, string[]>

function storageKey(tenantId: string | undefined, userId: string) {
  return `erp-idea-dump:recent-colors:v1:${tenantId ?? 'no-tenant'}:${userId}`
}

export function normalizeOfficeHex(hex: string): string | null {
  let value = hex.trim()
  if (!value) return null
  if (value.toUpperCase() === OFFICE_AUTOMATIC_TEXT.toUpperCase()) return null
  if (!value.startsWith('#')) value = `#${value}`
  if (/^#[0-9A-Fa-f]{3}$/.test(value)) {
    value = `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(value)) return null
  return value.toUpperCase()
}

function parseStore(raw: string | null): RecentColorsStore {
  if (!raw) return { text: [], highlight: [] }
  try {
    const parsed = JSON.parse(raw) as Partial<RecentColorsStore>
    const text = Array.isArray(parsed.text)
      ? parsed.text
          .map((c) => (typeof c === 'string' ? normalizeOfficeHex(c) : null))
          .filter((c): c is string => Boolean(c))
          .slice(0, RECENT_OFFICE_COLORS_LIMIT)
      : []
    const highlight = Array.isArray(parsed.highlight)
      ? parsed.highlight
          .map((c) => (typeof c === 'string' ? normalizeOfficeHex(c) : null))
          .filter((c): c is string => Boolean(c))
          .slice(0, RECENT_OFFICE_COLORS_LIMIT)
      : []
    return { text, highlight }
  } catch {
    return { text: [], highlight: [] }
  }
}

export function loadRecentOfficeColors(
  tenantId: string | undefined,
  userId: string,
): RecentColorsStore {
  if (typeof localStorage === 'undefined') return { text: [], highlight: [] }
  return parseStore(localStorage.getItem(storageKey(tenantId, userId)))
}

export function pushRecentOfficeColor(
  tenantId: string | undefined,
  userId: string,
  kind: OfficeColorKind,
  hex: string,
): string[] {
  const normalized = normalizeOfficeHex(hex)
  if (!normalized || typeof localStorage === 'undefined') {
    return loadRecentOfficeColors(tenantId, userId)[kind]
  }

  const store = loadRecentOfficeColors(tenantId, userId)
  const next = [
    normalized,
    ...store[kind].filter((c) => c !== normalized),
  ].slice(0, RECENT_OFFICE_COLORS_LIMIT)

  localStorage.setItem(
    storageKey(tenantId, userId),
    JSON.stringify({ ...store, [kind]: next }),
  )
  return next
}
