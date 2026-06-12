export type FontOption = {
  id: string
  name: string
  stack: string
  googleHref: string
  arabic: boolean
}

const W = '400;500;600;700'
const W57 = '400;500;700'
const W46 = '400;600;700'

function googleFamily(name: string): string {
  return name.replace(/ /g, '+')
}

function uiSans(
  id: string,
  name: string,
  opts?: { arabic?: boolean; weights?: string },
): FontOption {
  const weights = opts?.weights ?? W
  return {
    id,
    name,
    stack: `'${name}', ui-sans-serif, system-ui, sans-serif`,
    googleHref: `https://fonts.googleapis.com/css2?family=${googleFamily(name)}:wght@${weights}&display=swap`,
    arabic: opts?.arabic ?? false,
  }
}

function uiSerif(
  id: string,
  name: string,
  weights = W46,
  arabic = false,
): FontOption {
  return {
    id,
    name,
    stack: `'${name}', ui-serif, Georgia, serif`,
    googleHref: `https://fonts.googleapis.com/css2?family=${googleFamily(name)}:wght@${weights}&display=swap`,
    arabic,
  }
}

/** Polices curatées Google Fonts — pas de saisie libre. */
export const FONT_OPTIONS: FontOption[] = [
  // Sans-serif — UI & boutique
  uiSans('inter', 'Inter'),
  uiSans('roboto', 'Roboto'),
  uiSans('open-sans', 'Open Sans'),
  uiSans('lato', 'Lato'),
  uiSans('poppins', 'Poppins'),
  uiSans('montserrat', 'Montserrat'),
  uiSans('nunito', 'Nunito'),
  uiSans('dm-sans', 'DM Sans'),
  uiSans('source-sans-3', 'Source Sans 3'),
  uiSans('work-sans', 'Work Sans'),
  uiSans('plus-jakarta-sans', 'Plus Jakarta Sans'),
  uiSans('outfit', 'Outfit'),
  uiSans('manrope', 'Manrope'),
  uiSans('figtree', 'Figtree'),
  uiSans('rubik', 'Rubik'),
  uiSans('lexend', 'Lexend'),
  uiSans('sora', 'Sora'),
  uiSans('space-grotesk', 'Space Grotesk'),
  uiSans('albert-sans', 'Albert Sans'),
  uiSans('ibm-plex-sans', 'IBM Plex Sans'),
  uiSans('public-sans', 'Public Sans'),
  uiSans('urbanist', 'Urbanist'),
  uiSans('epilogue', 'Epilogue'),
  uiSans('mulish', 'Mulish'),
  uiSans('raleway', 'Raleway'),
  uiSans('karla', 'Karla'),
  uiSans('barlow', 'Barlow'),
  uiSans('ubuntu', 'Ubuntu'),
  uiSans('fira-sans', 'Fira Sans'),
  uiSans('instrument-sans', 'Instrument Sans'),
  uiSans('onest', 'Onest'),
  uiSans('bricolage-grotesque', 'Bricolage Grotesque'),
  uiSans('red-hat-display', 'Red Hat Display'),
  uiSans('geologica', 'Geologica'),
  uiSans('josefin-sans', 'Josefin Sans'),
  // Serif — titres & éditorial
  uiSerif('playfair', 'Playfair Display'),
  uiSerif('lora', 'Lora'),
  uiSerif('merriweather', 'Merriweather'),
  uiSerif('fraunces', 'Fraunces'),
  uiSerif('cormorant', 'Cormorant Garamond'),
  uiSerif('libre-baskerville', 'Libre Baskerville', '400;700'),
  uiSerif('source-serif-4', 'Source Serif 4'),
  uiSerif('dm-serif-display', 'DM Serif Display', '400'),
  uiSerif('bitter', 'Bitter'),
  // Arabe & bilingue
  uiSans('cairo', 'Cairo', { arabic: true }),
  uiSans('tajawal', 'Tajawal', { arabic: true, weights: W57 }),
  uiSans('noto-sans-arabic', 'Noto Sans Arabic', { arabic: true }),
  uiSans('almarai', 'Almarai', { arabic: true, weights: W57 }),
  uiSans('ibm-plex-sans-arabic', 'IBM Plex Sans Arabic', { arabic: true }),
  uiSans('readex-pro', 'Readex Pro', { arabic: true }),
  uiSans('el-messiri', 'El Messiri', { arabic: true, weights: W57 }),
  uiSerif('amiri', 'Amiri', '400;700', true),
]

const DEFAULT_FONT_STACK =
  FONT_OPTIONS.find((f) => f.id === 'inter')?.stack ??
  "'Inter', ui-sans-serif, system-ui, sans-serif"

export function fontStackById(id: string): string {
  return FONT_OPTIONS.find((f) => f.id === id)?.stack ?? DEFAULT_FONT_STACK
}

const loadedFontHrefs = new Set<string>()

function injectFontLink(href: string) {
  if (loadedFontHrefs.has(href)) return
  loadedFontHrefs.add(href)
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  document.head.appendChild(link)
}

export function loadThemeFonts(headingId: string, bodyId: string) {
  if (typeof document === 'undefined') return

  for (const id of [headingId, bodyId]) {
    const font = FONT_OPTIONS.find((f) => f.id === id)
    if (font) injectFontLink(font.googleHref)
  }
}

/** Précharge toutes les polices pour les aperçus dans les sélecteurs. */
export function preloadAllFonts() {
  if (typeof document === 'undefined') return
  for (const font of FONT_OPTIONS) {
    injectFontLink(font.googleHref)
  }
}

export function fontOptionById(id: string): FontOption | undefined {
  return FONT_OPTIONS.find((f) => f.id === id)
}
