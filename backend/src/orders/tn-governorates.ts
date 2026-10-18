/** 24 gouvernorats tunisiens (libellé canonique). */
export const TN_GOVERNORATES = [
  'Ariana',
  'Béja',
  'Ben Arous',
  'Bizerte',
  'Gabès',
  'Gafsa',
  'Jendouba',
  'Kairouan',
  'Kasserine',
  'Kébili',
  'Le Kef',
  'Mahdia',
  'Manouba',
  'Médenine',
  'Monastir',
  'Nabeul',
  'Sfax',
  'Sidi Bouzid',
  'Siliana',
  'Sousse',
  'Tataouine',
  'Tozeur',
  'Tunis',
  'Zaghouan',
] as const

export type TnGovernorate = (typeof TN_GOVERNORATES)[number]

const ALIASES: Record<string, TnGovernorate> = {
  ariana: 'Ariana',
  beja: 'Béja',
  béja: 'Béja',
  'ben arous': 'Ben Arous',
  benarous: 'Ben Arous',
  'ben-arous': 'Ben Arous',
  bizerte: 'Bizerte',
  gabes: 'Gabès',
  gabès: 'Gabès',
  gafsa: 'Gafsa',
  jendouba: 'Jendouba',
  kairouan: 'Kairouan',
  kasserine: 'Kasserine',
  kebili: 'Kébili',
  kébili: 'Kébili',
  kef: 'Le Kef',
  'le kef': 'Le Kef',
  'el kef': 'Le Kef',
  mahdia: 'Mahdia',
  manouba: 'Manouba',
  'la manouba': 'Manouba',
  medenine: 'Médenine',
  médenine: 'Médenine',
  monastir: 'Monastir',
  nabeul: 'Nabeul',
  sfax: 'Sfax',
  'sidi bouzid': 'Sidi Bouzid',
  sidibouzid: 'Sidi Bouzid',
  siliana: 'Siliana',
  sousse: 'Sousse',
  tataouine: 'Tataouine',
  tozeur: 'Tozeur',
  tunis: 'Tunis',
  zaghouan: 'Zaghouan',
}

function fold(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Mappe province Shopify / texte libre → gouvernorat canonique, sinon null. */
export function mapTnGovernorate(raw?: string | null): TnGovernorate | null {
  if (!raw?.trim()) return null
  const key = fold(raw)
  if (ALIASES[key]) return ALIASES[key]
  for (const gov of TN_GOVERNORATES) {
    if (fold(gov) === key) return gov
  }
  // match partiel (ex. "Gouvernorat de Sfax")
  for (const gov of TN_GOVERNORATES) {
    const g = fold(gov)
    if (key.includes(g) || g.includes(key)) return gov
  }
  return null
}

/** Province → gouvernorat ; fallback city si city est un gouvernorat connu. */
export function resolveShippingGov(province?: string | null, city?: string | null): string | null {
  return mapTnGovernorate(province) ?? mapTnGovernorate(city) ?? (province?.trim() || null)
}
