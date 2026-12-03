/** Loose Tunisian matricule fiscal — mirrors backend `normalizeMf`. */
const MF_LOOSE =
  /^(\d{7})\s*[\/\-]?\s*([A-Za-z])\s*[\/\-]?\s*([A-Za-z])\s*[\/\-]?\s*(\d{3})$/

/** Uppercase + trim; canonical `1234567/A/M/000` when the loose pattern matches. */
export function normalizeSupplierMfInput(raw: string): string {
  const s = raw.trim()
  if (!s) return ''
  const m = MF_LOOSE.exec(s.replace(/\s+/g, ''))
  if (!m) return s.toUpperCase()
  return `${m[1]}/${m[2]!.toUpperCase()}/${m[3]!.toUpperCase()}/${m[4]}`
}
