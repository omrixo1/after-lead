/**
 * Spellings the folding + consonant skeleton (geo-normalize) cannot bring together: glued words, colloquial names,
 * « ville » for the Médina délégation, plurals. Keys and values are folded (geoTokens joined by spaces); a key matches
 * whole words of the query.
 */
export const GEO_QUERY_ALIASES: Readonly<Record<string, string>> = {
  bnarous: 'ben arous',
  benarous: 'ben arous',
  'bn arous': 'ben arous',
  'b arous': 'ben arous',
  manzah: 'menzah',
  menzeh: 'menzah',
  manzeh: 'menzah',
  'ariana ville': 'ariana medina',
  'tunis ville': 'tunis medina',
  'sfax ville': 'sfax medina',
  'sousse ville': 'sousse medina',
  'gabes ville': 'gabes medina',
  soussa: 'sousse',
  susa: 'sousse',
  safax: 'sfax',
  sfakes: 'sfax',
  nabel: 'nabeul',
  jerba: 'djerba',
  jarba: 'djerba',
  'houmet souk': 'houmt souk',
  'hoummet souk': 'houmt souk',
  'houmt essouk': 'houmt souk',
  bousaid: 'bou said',
  'sidi bousaid': 'sidi bou said',
  cun: 'centre urbain nord',
  berges: 'berge',
  'lac 1': 'berge du lac',
  'lac 2': 'berge du lac',
  'halk el oued': 'la goulette',
  'halq el oued': 'la goulette',
  'hammam lenf': 'hammam lif',
  'hamam lif': 'hammam lif',
  'hamam sousse': 'hammam sousse',
  kairouane: 'kairouan',
  mannouba: 'manouba',
  'menzel temim': 'menzel temime',
  slimane: 'soliman',
  slemane: 'soliman',
  solimane: 'soliman',
  sulayman: 'soliman',
  tadhamen: 'ettadhamen',
  // Arabic, glued forms
  'بنعروس': 'بن عروس',
  'حلق واد': 'حلق الوادي',
}

const ALIAS_KEYS = Object.keys(GEO_QUERY_ALIASES).sort((a, b) => b.length - a.length)

/** Folded query with its aliases applied (longest keys first, whole words only). */
export function applyGeoAliases(folded: string): string {
  let out = ` ${folded} `
  for (const k of ALIAS_KEYS) out = out.split(` ${k} `).join(` ${GEO_QUERY_ALIASES[k]} `)
  return out.trim()
}
