/** Code technique (statut menu « Marquer » ou slug motif d’annulation) : minuscules + chiffres + _. */
const COD_SETTINGS_VALUE_SLUG_RE = /^[a-z][a-z0-9_]{0,62}$/

export const COD_SETTINGS_VALUE_SLUG_MAX_LEN = 64

export function isValidCodSettingsValueSlug(raw: string): boolean {
  const s = raw.trim()
  return (
    s.length > 0 &&
    s.length <= COD_SETTINGS_VALUE_SLUG_MAX_LEN &&
    COD_SETTINGS_VALUE_SLUG_RE.test(s)
  )
}
