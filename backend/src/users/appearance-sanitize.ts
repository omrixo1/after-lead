/**
 * Assainissement des préférences d’apparence (Réglages → Apparence).
 * Objet partiel : seules les clés connues et valeurs valides survivent.
 * Une clé absente = héritée (défaut espace de travail puis défaut app).
 */

const ENUMS: Record<string, readonly string[]> = {
  theme: ['light', 'dark', 'system'],
  fontFamily: ['inter', 'system'],
  textSize: ['small', 'normal', 'large', 'xlarge'],
  fontWeight: ['normal', 'strong'],
  density: ['compact', 'comfortable', 'spacious'],
  sidebarWidth: ['narrow', 'normal', 'wide'],
  radius: ['square', 'rounded', 'large'],
  motion: ['normal', 'reduced'],
  locale: ['fr', 'en', 'ar'],
  numerals: ['latin', 'arab'],
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/

export function sanitizeAppearance(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  const src = input as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [key, allowed] of Object.entries(ENUMS)) {
    const value = src[key]
    if (typeof value === 'string' && allowed.includes(value)) out[key] = value
  }
  if (typeof src.accentColor === 'string' && HEX_RE.test(src.accentColor)) {
    out.accentColor = src.accentColor.toLowerCase()
  }
  if (typeof src.sidebarCollapsedDefault === 'boolean') {
    out.sidebarCollapsedDefault = src.sidebarCollapsedDefault
  }
  return out
}
