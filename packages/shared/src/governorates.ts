import type { AppLocale } from './date.js'
import { GEO_I18N } from './geo-messages.js'

export type GovernorateMessageKey = keyof (typeof GEO_I18N)['ar']

const GOVERNORATE_KEYS: Record<string, GovernorateMessageKey> = {
  ariana: 'geo.governorate.ariana',
  beja: 'geo.governorate.beja',
  'ben arous': 'geo.governorate.benArous',
  benarous: 'geo.governorate.benArous',
  bizerte: 'geo.governorate.bizerte',
  bizerta: 'geo.governorate.bizerte',
  gabes: 'geo.governorate.gabes',
  gafsa: 'geo.governorate.gafsa',
  jendouba: 'geo.governorate.jendouba',
  kairouan: 'geo.governorate.kairouan',
  kasserine: 'geo.governorate.kasserine',
  kebili: 'geo.governorate.kebili',
  kef: 'geo.governorate.kef',
  mahdia: 'geo.governorate.mahdia',
  manouba: 'geo.governorate.manouba',
  medenine: 'geo.governorate.medenine',
  monastir: 'geo.governorate.monastir',
  nabeul: 'geo.governorate.nabeul',
  sfax: 'geo.governorate.sfax',
  'sidi bouzid': 'geo.governorate.sidiBouzid',
  siliana: 'geo.governorate.siliana',
  sousse: 'geo.governorate.sousse',
  tataouine: 'geo.governorate.tataouine',
  tozeur: 'geo.governorate.tozeur',
  tunis: 'geo.governorate.tunis',
  zaghouan: 'geo.governorate.zaghouan',
}

function normalizeGovernorate(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-_.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(le|la|el|al) /, '')
}

/** Display name for a stored governorate; stored values are never rewritten. */
export function governorateLabel(value: string | null | undefined, locale: AppLocale): string {
  const raw = value ?? ''
  if (locale !== 'ar' || !raw.trim()) return raw
  const key = GOVERNORATE_KEYS[normalizeGovernorate(raw)]
  return key ? GEO_I18N.ar[key] : raw
}
