/**
 * Quantity wording in variant names / Shopify options: "2 pièces", "x3", "pack de 3", "2+1", "حبتين", "زوز"…
 * Pure functions, no imports: shared by the manual proposal (`quantity-offers.ts`) and the auto detector.
 */

/** Largest N a quantity offer may have (also the cap for anything the parser reads). */
export const MAX_OFFER_QUANTITY = 50

/** Titles that are only a number ("2") are read as a quantity up to here, so shoe sizes never are. */
export const BARE_TITLE_MAX = 12

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩'
const PERSIAN_INDIC = '۰۱۲۳۴۵۶۷۸۹'

/**
 * Lower-case, accent-free text: Latin diacritics, Arabic harakat/tatweel, alef/ya/ta-marbuta variants,
 * × → x and Arabic-Indic digits → ASCII, so one regex handles FR / EN / AR / Darija.
 */
export function normalizeOfferText(raw: string): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
    .toLowerCase()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/×|✕|✖/g, 'x')
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_INDIC.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim()
}

const WORD_NUMBERS: Record<string, number> = {
  // fr / en
  un: 1, une: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5,
  six: 6, sept: 7, seven: 7, huit: 8, eight: 8, neuf: 9, nine: 9, dix: 10, ten: 10,
  // Arabic / Darija (normalized: ة→ه, أ→ا)
  واحد: 1, واحده: 1, وحده: 1,
  اثنين: 2, اثنان: 2, اتنين: 2, زوز: 2, زوج: 2, جوز: 2,
  ثلاثه: 3, ثلاث: 3, تلاته: 3, تلات: 3,
  اربعه: 4, اربع: 4,
  خمسه: 5, خمس: 5,
  سته: 6, ست: 6,
  سبعه: 7, سبع: 7,
  ثمانيه: 8, ثمان: 8,
  تسعه: 9, تسع: 9,
  عشره: 10, عشر: 10,
  // Latin Darija
  zouz: 2, zouj: 2, zoz: 2, tlata: 3,
}

/** Arabic dual forms already say "two" ("حبتين" = 2 pieces). */
const DUAL_WORDS: Record<string, number> = { حبتين: 2, حبتان: 2, قطعتين: 2, قطعتان: 2, علبتين: 2, علبتان: 2 }
/** Arabic singular unit words alone mean one ("حبة" = one piece). */
const SINGLE_WORDS = new Set(['حبه', 'قطعه', 'وحده', 'علبه'])

const L = '(?<![\\p{L}\\p{N}])'
const R = '(?![\\p{L}\\p{N}])'

const NUM_WORDS = Object.keys(WORD_NUMBERS)
  .sort((a, b) => b.length - a.length)
  .join('|')
const NUM = `(\\d{1,3}|${NUM_WORDS})`
const UNIT =
  '(?:pieces?|pcs?|unites?|units?|items?|articles?|bouteilles?|flacons?|boites?|sachets?|packs?|paires?|pairs?|' +
  'قطع|قطعه|حبات|حبه|وحدات|وحده|علب|علبه)'

const PLUS = new RegExp(`${L}(\\d{1,2})\\s*\\+\\s*(\\d{1,2})${R}`, 'u')
const MULT_AFTER = new RegExp(`${L}x\\s*${NUM}${R}`, 'u')
const MULT_BEFORE = new RegExp(`${L}${NUM}\\s*x${R}`, 'u')
const LABEL = new RegExp(
  `${L}(?:pack|lot|bundle|set|kit|offre|offer|promo|buy|achetez|عرض|لوت|باك|مجموعه|باقه)\\s*(?:de|of|d|:|-|n°|no)?\\s*${NUM}${R}`,
  'u',
)
const UNITS = new RegExp(`${L}${NUM}\\s*${UNIT}${R}`, 'u')
const BARE = new RegExp(`^${NUM}$`, 'u')

/** Shopify option names that hold the quantity ("Quantité", "Pack", "الكمية"…), compared normalized. */
const QUANTITY_OPTION_NAMES = new Set(
  [
    'quantite', 'quantity', 'qty', 'qte', 'quantites', 'offre', 'offres', 'offer', 'offers', 'pack', 'packs',
    'lot', 'lots', 'nombre', 'nb', 'الكميه', 'كميه', 'الكمية', 'عدد', 'العدد', 'العرض', 'عرض',
  ].map(normalizeOfferText),
)

export function isQuantityOptionName(name: string | null | undefined): boolean {
  return name != null && QUANTITY_OPTION_NAMES.has(normalizeOfferText(name))
}

function toNumber(token: string): number | null {
  if (/^\d+$/.test(token)) return Number(token)
  return WORD_NUMBERS[token] ?? null
}

export type QuantityKind = 'plus' | 'multiplier' | 'label' | 'unit' | 'word' | 'bare' | 'option'

export type QuantityMatch = {
  n: number
  kind: QuantityKind
  /** The normalized text around the quantity ("rouge x2" → "rouge"): what is left of the option value. */
  rest: string
}

function ok(n: number | null): n is number {
  return n != null && Number.isInteger(n) && n >= 1 && n <= MAX_OFFER_QUANTITY
}

function cut(text: string, m: RegExpMatchArray): string {
  const at = m.index ?? 0
  return `${text.slice(0, at)} ${text.slice(at + m[0].length)}`.replace(/\s+/g, ' ').trim()
}

/**
 * Quantity carried by ONE option value / title segment, or null.
 * `optionName` (Shopify) tells whether the value is a quantity option: then a bare number is the quantity;
 * for any other named option (Taille, Couleur…) bare numbers are never read as a quantity.
 */
export function parseQuantity(raw: string, opts: { optionName?: string | null } = {}): QuantityMatch | null {
  const text = normalizeOfferText(raw)
  if (!text) return null
  const named = opts.optionName != null && opts.optionName.trim() !== ''
  const quantityOption = named && isQuantityOptionName(opts.optionName)

  const plus = text.match(PLUS)
  if (plus) {
    const n = Number(plus[1]) + Number(plus[2])
    if (ok(n) && Number(plus[1]) >= 1 && Number(plus[2]) >= 1) {
      // "2+1 gratuit" → the free word belongs to the quantity.
      const tail = new RegExp(`^\\s*(?:gratuit(?:e|es|s)?|offert(?:e|es|s)?|free|gratis|مجاني|مجانا|هديه)${R}`, 'u')
      const after = text.slice((plus.index ?? 0) + plus[0].length)
      const free = after.match(tail)
      const rest = cut(text, plus)
      return { n, kind: 'plus', rest: free ? rest.replace(free[0].trim(), ' ').replace(/\s+/g, ' ').trim() : rest }
    }
  }
  for (const [re, kind] of [
    [MULT_AFTER, 'multiplier'],
    [MULT_BEFORE, 'multiplier'],
    [LABEL, 'label'],
    [UNITS, 'unit'],
  ] as const) {
    const m = text.match(re)
    if (!m) continue
    const n = toNumber(m[1]!)
    if (ok(n)) return { n, kind, rest: cut(text, m) }
  }

  // Whole value is "حبتين" / "حبة" / "زوز" / "3"…
  const dual = DUAL_WORDS[text]
  if (dual) return { n: dual, kind: 'word', rest: '' }
  if (SINGLE_WORDS.has(text)) return { n: 1, kind: 'word', rest: '' }
  const bare = text.match(BARE)
  if (bare) {
    const n = toNumber(bare[1]!)
    if (ok(n)) {
      if (quantityOption) return { n, kind: 'option', rest: '' }
      if (!named && n <= BARE_TITLE_MAX) return { n, kind: 'bare', rest: '' }
    }
  }
  return null
}

/** Words that describe the quantity itself, never a real option (colour, size…). */
const GENERIC_WORDS = new Set(
  [
    'pack', 'packs', 'lot', 'lots', 'bundle', 'set', 'kit', 'offre', 'offres', 'offer', 'offers', 'promo', 'promotion',
    'de', 'of', 'd', 'du', 'des', 'la', 'le', 'les', 'un', 'une', 'and', 'et', 'pour', 'for', 'x', 'gratuit', 'gratuite',
    'offert', 'offerte', 'free', 'piece', 'pieces', 'pc', 'pcs', 'unite', 'unites', 'unit', 'units', 'article', 'articles',
    'item', 'items', 'default', 'title', 'option', 'choix', 'variante', 'variant', 'standard', 'normal', 'simple', 'single',
    'unique', 'seul', 'seule', 'unitaire', 'paire', 'paires', 'pair', 'pairs', 'boite', 'boites', 'sachet', 'sachets',
    'عرض', 'لوت', 'باك', 'قطع', 'قطعه', 'حبه', 'حبات', 'وحده', 'وحدات', 'علب', 'علبه', 'مجموعه', 'باقه',
  ].map(normalizeOfferText),
)

export function offerWords(text: string): string[] {
  return normalizeOfferText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

/**
 * The words of a value that are neither generic quantity words, numbers, nor part of the product title
 * ("Rouge x2" → ["rouge"]; "Pack 3 pièces" → []). Empty = the value only talks about quantity.
 */
export function meaningfulWords(text: string, productTitle = ''): string[] {
  const product = new Set(offerWords(productTitle).filter((w) => w.length >= 3))
  return offerWords(text).filter((w) => !GENERIC_WORDS.has(w) && !/^\d+$/.test(w) && !product.has(w))
}
