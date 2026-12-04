/**
 * Apparence (Réglages → Apparence) — couche unique de préférences.
 *
 * Résolution : défaut application < défaut espace de travail < choix
 * personnel. Tout est appliqué via des jetons CSS (variables sur :root
 * et attributs data-*), jamais de valeurs codées en dur dans les
 * composants. Le résultat fusionné est caché en localStorage pour le
 * script de démarrage (index.html) qui l’applique avant premier paint.
 */

export type AppearanceTheme = 'light' | 'dark' | 'system'
export type AppearanceFont = 'inter' | 'system'
/** Arabic companion font — Noto matches Shopify; IBM remains selectable. */
export type AppearanceArabicFont = 'noto' | 'ibm'
export type AppearanceTextSize = 'small' | 'normal' | 'large' | 'xlarge'
export type AppearanceWeight = 'normal' | 'strong'
export type AppearanceDensity = 'compact' | 'comfortable' | 'spacious'
export type AppearanceSidebarWidth = 'narrow' | 'normal' | 'wide'
export type AppearanceRadius = 'square' | 'rounded' | 'large'
export type AppearanceMotion = 'normal' | 'reduced'
export type AppearanceLocale = 'fr' | 'en' | 'ar'
export type AppearanceNumerals = 'latin' | 'arab'

export type Appearance = {
  theme: AppearanceTheme
  /** null = accent de marque (défaut produit). */
  accentColor: string | null
  fontFamily: AppearanceFont
  arabicFont: AppearanceArabicFont
  textSize: AppearanceTextSize
  fontWeight: AppearanceWeight
  density: AppearanceDensity
  sidebarWidth: AppearanceSidebarWidth
  sidebarCollapsedDefault: boolean
  radius: AppearanceRadius
  motion: AppearanceMotion
  locale: AppearanceLocale
  numerals: AppearanceNumerals
}

export type PartialAppearance = Partial<Omit<Appearance, 'accentColor'>> & {
  accentColor?: string | null
}

export const APP_APPEARANCE_DEFAULTS: Appearance = {
  theme: 'system',
  accentColor: null,
  fontFamily: 'inter',
  arabicFont: 'noto',
  textSize: 'normal',
  fontWeight: 'normal',
  density: 'comfortable',
  sidebarWidth: 'normal',
  sidebarCollapsedDefault: false,
  radius: 'rounded',
  motion: 'normal',
  locale: 'fr',
  numerals: 'latin',
}

/** Palette d’accents proposée (tous vérifiés AA après ajustement éventuel). */
export const ACCENT_PRESETS = [
  '#fc5a31',
  '#dc2626',
  '#7c3aed',
  '#2563eb',
  '#0284c7',
  '#059669',
  '#d97706',
  '#111827',
] as const

/** Base rem visée par taille de texte (px pour html 16px de référence). */
export const TEXT_SIZE_PX: Record<AppearanceTextSize, number> = {
  small: 13,
  normal: 14,
  large: 15,
  xlarge: 16,
}

const ENUMS: Record<string, readonly string[]> = {
  theme: ['light', 'dark', 'system'],
  fontFamily: ['inter', 'system'],
  arabicFont: ['noto', 'ibm'],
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

/** Ne conserve que les clés connues et valeurs valides (miroir backend). */
export function sanitizeAppearance(input: unknown): PartialAppearance {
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
  if (src.accentColor === null) out.accentColor = null
  if (typeof src.sidebarCollapsedDefault === 'boolean') {
    out.sidebarCollapsedDefault = src.sidebarCollapsedDefault
  }
  return out as PartialAppearance
}

/**
 * Fusion des préférences : le choix personnel prime sur la valeur par
 * défaut de l’espace de travail, qui prime sur le défaut application.
 * `accentColor: null` explicite = retour à l’accent de marque.
 */
export function mergeAppearance(
  workspace: unknown,
  user: unknown,
): Appearance {
  const merged: Appearance = {
    ...APP_APPEARANCE_DEFAULTS,
    ...sanitizeAppearance(workspace),
    ...sanitizeAppearance(user),
  }
  return merged
}

/** Thème effectif (résout « Système » via l’OS). */
export function resolveTheme(theme: AppearanceTheme, systemDark: boolean): 'light' | 'dark' {
  if (theme === 'system') return systemDark ? 'dark' : 'light'
  return theme
}

/* ---------- Contraste WCAG ---------- */

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Ratio de contraste WCAG entre deux couleurs hexadécimales. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a)
  const lb = luminance(b)
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

export type AccentCheck = {
  /** Couleur utilisable (ajustée si nécessaire). */
  hex: string
  /** true si la couleur d’origine a dû être assombrie pour passer AA. */
  adjusted: boolean
  /** Ratio final face au blanc (texte blanc sur bouton / texte sur fond blanc). */
  ratio: number
}

/**
 * Garantit WCAG AA (≥ 4.5) pour l’accent utilisé en bouton (texte blanc)
 * et en texte sur fond blanc : assombrit par paliers jusqu’à conformité.
 */
export function ensureAccentContrast(hex: string): AccentCheck {
  const clean = HEX_RE.test(hex) ? hex.toLowerCase() : '#000000'
  let [r, g, b] = hexToRgb(clean)
  let current = clean
  let ratio = contrastRatio(current, '#ffffff')
  let steps = 0
  while (ratio < 4.5 && steps < 40) {
    r *= 0.93
    g *= 0.93
    b *= 0.93
    current = rgbToHex(r, g, b)
    ratio = contrastRatio(current, '#ffffff')
    steps += 1
  }
  return { hex: current, adjusted: current !== clean, ratio }
}

/* ---------- Application (jetons CSS) ---------- */

const FONT_STACKS: Record<AppearanceFont, string> = {
  inter: `'Inter Variable', Inter, 'Noto Sans Arabic', ui-sans-serif, system-ui, sans-serif`,
  system: `ui-sans-serif, system-ui, 'Noto Sans Arabic', 'Inter Variable', sans-serif`,
}
const ARABIC_FONT_STACKS: Record<AppearanceArabicFont, string> = {
  noto: `'Noto Sans Arabic', 'Inter Variable', ui-sans-serif, system-ui, sans-serif`,
  ibm: `'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Inter Variable', ui-sans-serif, system-ui, sans-serif`,
}

export const RADIUS_VALUES: Record<AppearanceRadius, string> = {
  square: '0rem',
  rounded: '0.5rem',
  large: '0.875rem',
}

/** Applique immédiatement l’apparence fusionnée à tout le document. */
export function applyAppearance(prefs: Appearance) {
  if (typeof document === 'undefined') return
  const root = document.documentElement

  // Thème (classe dark + color-scheme), « Système » résolu via l’OS.
  const systemDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  const resolved = resolveTheme(prefs.theme, systemDark)
  root.classList.toggle('dark', resolved === 'dark')
  root.style.colorScheme = resolved === 'dark' ? 'dark' : 'light'
  try {
    window.localStorage.setItem('erp_theme_v1', prefs.theme)
  } catch {
    // stockage indisponible
  }

  // Taille de texte : rem root = 16px × scale; body = 0.9286rem (13px at normal) — see index.css.
  root.style.setProperty('--erp-font-scale', String(TEXT_SIZE_PX[prefs.textSize] / 16))
  root.dataset.textSize = prefs.textSize

  // Police : Inter (défaut) ou Système ; AR → Noto (défaut) ou IBM (Apparence).
  root.style.setProperty(
    '--font-sans',
    prefs.locale === 'ar'
      ? ARABIC_FONT_STACKS[prefs.arabicFont ?? 'noto']
      : FONT_STACKS[prefs.fontFamily],
  )
  root.dataset.fontFamily = prefs.fontFamily
  root.dataset.arabicFont = prefs.arabicFont ?? 'noto'

  // Graisse, densité, coins, animations, chiffres : attributs data-*.
  root.dataset.fontWeight = prefs.fontWeight
  root.setAttribute('data-ui-density', prefs.density)
  root.style.setProperty('--radius', RADIUS_VALUES[prefs.radius])
  root.dataset.radius = prefs.radius
  root.dataset.motion = prefs.motion
  root.dataset.numerals = prefs.numerals

  // Barre latérale : Shopify 2026 default 220; prefs narrow/wide = 200 / 280 (+ rail replié).
  const sidebarPx =
    prefs.sidebarWidth === 'narrow' ? 200 : prefs.sidebarWidth === 'wide' ? 280 : 220
  root.style.setProperty('--erp-sidebar-expanded-width', `${sidebarPx}px`)
  root.style.setProperty('--sidebar-width', `${sidebarPx}px`)
  root.style.setProperty('--erp-sidebar-collapsed-width', '64px')
  root.style.setProperty('--sidebar-width-collapsed', '64px')

  // Accent : variable --primary (boutons, liens actifs), AA garanti.
  if (prefs.accentColor) {
    const check = ensureAccentContrast(prefs.accentColor)
    root.style.setProperty('--primary', check.hex)
    root.style.setProperty('--brand-orange', check.hex)
    root.dataset.accent = check.hex
  } else {
    root.style.removeProperty('--primary')
    root.style.removeProperty('--brand-orange')
    delete root.dataset.accent
  }
}

/* ---------- Cache local (boot avant premier paint) ---------- */

export const APPEARANCE_CACHE_KEY = 'erp_appearance_v1'

export type AppearanceCache = {
  workspace: PartialAppearance
  user: PartialAppearance
}

export function persistAppearanceCache(cache: AppearanceCache) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      APPEARANCE_CACHE_KEY,
      JSON.stringify({
        workspace: sanitizeAppearance(cache.workspace),
        user: sanitizeAppearance(cache.user),
      }),
    )
  } catch {
    // stockage indisponible
  }
}

export function readAppearanceCache(): AppearanceCache {
  if (typeof window === 'undefined') return { workspace: {}, user: {} }
  try {
    const raw = window.localStorage.getItem(APPEARANCE_CACHE_KEY)
    if (!raw) return { workspace: {}, user: {} }
    const parsed = JSON.parse(raw) as Partial<AppearanceCache>
    return {
      workspace: sanitizeAppearance(parsed.workspace),
      user: sanitizeAppearance(parsed.user),
    }
  } catch {
    return { workspace: {}, user: {} }
  }
}

/** Apparence fusionnée depuis le cache (utilisée au démarrage). */
export function cachedAppearance(): Appearance {
  const cache = readAppearanceCache()
  return mergeAppearance(cache.workspace, cache.user)
}
