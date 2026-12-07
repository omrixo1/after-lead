/**
 * Text keys for the Tunisian place search: one folding for French / Latin transliterations and Arabic, and a
 * consonant « skeleton » so the usual spelling variants meet (menzah / manzah / menzeh, bnarous / ben arous,
 * ouardia / ouerdia, djerba / jerba).
 */

const ROMAN: Record<string, string> = {
  i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10',
}

/** Words that never identify a place on their own (articles, « près de », street words). */
export const GEO_STOPWORDS = new Set([
  'el', 'al', 'la', 'le', 'les', 'l', 'de', 'du', 'des', 'd', 'et', 'a', 'au', 'aux', 'en', 'sur', 'pres', 'face',
  'cote', 'derriere', 'devant', 'rue', 'avenue', 'av', 'route', 'rte', 'km', 'n', 'no', 'num', 'numero', 'imm',
  'immeuble', 'bloc', 'appartement', 'app', 'apt', 'etage', 'porte', 'villa', 'maison', 'pharmacie', 'mosquee',
  'ecole', 'lycee', 'cafe', 'station', 'gouvernorat', 'delegation', 'tunisie', 'tunisia', 'ville', 'city',
  'في', 'قرب', 'نهج', 'شارع', 'ولاية', 'معتمدية', 'عمارة',
])

/** Arabic: no diacritics / tatweel, one alef, ta marbuta → ha, alef maqsura → ya. */
function foldArabic(s: string): string {
  return s
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
}

/** Lower-case words: accents, punctuation and apostrophes removed; roman numerals → digits; « ال » dropped. */
export function geoTokens(value: string | null | undefined): string[] {
  const base = foldArabic(
    (value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase(),
  )
  const out: string[] = []
  for (const raw of base.split(/[^a-z0-9\u0600-\u06ff]+/)) {
    if (!raw) continue
    let w = raw
    if (/^[\u0600-\u06ff]+$/.test(w) && w.startsWith('ال') && w.length > 3) w = w.slice(2)
    if (/^[\u0600-\u06ff]+$/.test(w) && w.startsWith('وال') && w.length > 4) w = w.slice(3)
    out.push(ROMAN[w] ?? w)
  }
  return out
}

/** Tokens of a name with an apostrophe both joined and split (« M'Saken » → msaken + m saken). */
export function nameTokenVariants(name: string): string[][] {
  const joined = geoTokens(name.replace(/['’`]/g, ''))
  const split = geoTokens(name.replace(/['’`]/g, ' '))
  return joined.join(' ') === split.join(' ') ? [joined] : [joined, split]
}

/**
 * Consonant skeleton of a Latin token: dj → j, ou / w → u, q → k, ch / sh → c, gh → g, vowels dropped after the first
 * letter, doubled letters collapsed. Digits and Arabic tokens are returned unchanged.
 */
export function geoSkeleton(token: string): string {
  if (!/^[a-z]+$/.test(token)) return token
  const t = token
    .replace(/dj/g, 'j')
    .replace(/ou/g, 'u')
    .replace(/w/g, 'u')
    .replace(/q/g, 'k')
    .replace(/[cs]h/g, 'c')
    .replace(/gh/g, 'g')
    .replace(/ph/g, 'f')
  const head = t[0]
  const rest = t.slice(1).replace(/[aeiouy]/g, '')
  return (head + rest).replace(/(.)\1+/g, '$1')
}

/**
 * The Arabic article fused into a transliteration (« Ennasr », « Essijoumi », « Ettadhamen », « Ezzahra »): the
 * token without it, or null.
 */
export function withoutFusedArticle(token: string): string | null {
  const m = /^e([lnrstdz])\1(.{3,})$/.exec(token)
  return m ? m[1] + m[2] : null
}
