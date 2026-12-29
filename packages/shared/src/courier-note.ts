/** Intigo Partner V3 `additional_info` (create) and parcel `comment` (PATCH) max length. */
export const INTIGO_COURIER_NOTE_MAX = 500

export const DEFAULT_COURIER_NOTE_CHIPS = [
  'Appeler avant',
  'Après 17 h',
  'Le matin',
  'Fragile',
  'Paiement exact',
] as const

const CHIP_MAX = 40
const CHIP_LIST_MAX = 12

export function toggleCourierNoteChip(note: string, chip: string): string {
  const token = chip.trim()
  if (!token) return note
  const parts = note
    .split(/\s*[·,;]\s*|\n+/)
    .map((part) => part.trim())
    .filter(Boolean)
  const idx = parts.findIndex((part) => part.toLowerCase() === token.toLowerCase())
  if (idx >= 0) {
    parts.splice(idx, 1)
    return parts.join(' · ')
  }
  return [...parts, token].join(' · ')
}

export function courierNoteHasChip(note: string, chip: string): boolean {
  const token = chip.trim().toLowerCase()
  if (!token) return false
  return note
    .split(/\s*[·,;]\s*|\n+/)
    .map((part) => part.trim().toLowerCase())
    .includes(token)
}

/** Tenant chips from settings JSON. Missing / invalid → the default list. Empty array stays empty. */
export function sanitizeCourierNoteChips(input: unknown, fallbackToDefault = true): string[] {
  if (!Array.isArray(input)) return fallbackToDefault ? [...DEFAULT_COURIER_NOTE_CHIPS] : []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of input) {
    if (typeof item !== 'string') continue
    const chip = item.trim().slice(0, CHIP_MAX)
    if (!chip) continue
    const key = chip.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(chip)
    if (out.length >= CHIP_LIST_MAX) break
  }
  return out
}

export function courierNoteChipsFromAppearance(appearance: unknown): string[] {
  if (!appearance || typeof appearance !== 'object' || Array.isArray(appearance)) {
    return [...DEFAULT_COURIER_NOTE_CHIPS]
  }
  const raw = (appearance as { courierNoteChips?: unknown }).courierNoteChips
  if (raw === undefined) return [...DEFAULT_COURIER_NOTE_CHIPS]
  return sanitizeCourierNoteChips(raw, false)
}
