import type { AppLocale } from './date.js'
import { TN_DELEGATIONS } from './tn-delegations-data.js'

export { TN_DELEGATIONS }

/** Accent / case / punctuation-insensitive key for gouvernorat and délégation names. */
export function foldGeoName(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(le|la|el|al|l) /, '')
}

const GOV_ALIASES: Record<string, string> = {
  manubah: 'Manouba',
  mannouba: 'Manouba',
  kef: 'Le Kef',
  kassrine: 'Kasserine',
  'sidi bou zid': 'Sidi Bouzid',
  bizerta: 'Bizerte',
  benarous: 'Ben Arous',
}

const GOV_BY_KEY = new Map<string, string>(Object.keys(TN_DELEGATIONS).map((g) => [foldGeoName(g), g]))

/** Canonical gouvernorat label (as stored on orders) for any spelling; null when unknown. */
export function canonicalGovernorate(value: string | null | undefined): string | null {
  const key = foldGeoName(value)
  if (!key) return null
  return GOV_BY_KEY.get(key) ?? GOV_ALIASES[key] ?? null
}

export type Delegation = { name: string; ar: string; governorate: string }

/** Délégations of a gouvernorat (empty when the gouvernorat is unknown). */
export function delegationsOf(governorate: string | null | undefined): Delegation[] {
  const gov = canonicalGovernorate(governorate)
  if (!gov) return []
  return (TN_DELEGATIONS[gov] ?? []).map(([name, ar]) => ({ name, ar, governorate: gov }))
}

/** Common spellings that differ from the reference list beyond accents / articles. */
const DELEGATION_ALIASES: Record<string, string> = {
  'ariana ville': 'Ariana Médina',
  ariana: 'Ariana Médina',
  'la soukra': 'Soukra',
  'cite ettadhamen': 'Ettadhamen',
  'le bardo': 'Bardo',
  menzah: 'El Menzah',
  'el omrane': 'Omrane',
  'el omrane superieur': 'Omrane Supérieur',
  medina: 'Médina',
  'tunis medina': 'Médina',
  'sousse ville': 'Sousse Médina',
  'sfax ville': 'Sfax Médina',
  'msaken': "M'Saken",
  'mhamdia': "M'Hamdia",
}

/**
 * The délégation of the reference list matching a stored / typed value (accents, case, articles ignored), searched in
 * the gouvernorat when it is known. Null = not a délégation of the list (the user must pick one).
 */
export function matchDelegation(governorate: string | null | undefined, value: string | null | undefined): Delegation | null {
  const key = foldGeoName(value)
  if (!key) return null
  const pool = canonicalGovernorate(governorate)
    ? delegationsOf(governorate)
    : Object.keys(TN_DELEGATIONS).flatMap((g) => delegationsOf(g))
  const exact = pool.find((d) => foldGeoName(d.name) === key || d.ar === (value ?? '').trim())
  if (exact) return exact
  const alias = DELEGATION_ALIASES[key]
  if (alias) return pool.find((d) => d.name === alias) ?? null
  return null
}

/**
 * Délégation vs gouvernorat check. `ok` = blank délégation, unknown gouvernorat, or a délégation of that gouvernorat;
 * `elsewhere` = a délégation of another gouvernorat (« La Marsa » under Ariana: one of the two is wrong);
 * `notInList` = free text that is not a délégation of the list.
 */
export type DelegationCheck =
  | { kind: 'ok' }
  | { kind: 'elsewhere'; delegation: string; governorate: string; actualGovernorate: string }
  | { kind: 'notInList'; delegation: string; governorate: string }

export function checkDelegation(governorate: string | null | undefined, value: string | null | undefined): DelegationCheck {
  const gov = canonicalGovernorate(governorate)
  const raw = (value ?? '').trim()
  if (!gov || !foldGeoName(raw) || raw === '-') return { kind: 'ok' }
  if (matchDelegation(gov, raw)) return { kind: 'ok' }
  const other = matchDelegation(null, raw)
  if (other && other.governorate !== gov) {
    return { kind: 'elsewhere', delegation: other.name, governorate: gov, actualGovernorate: other.governorate }
  }
  return { kind: 'notInList', delegation: raw, governorate: gov }
}

/** Display name of a délégation (Arabic in the Arabic UI when it is in the list; stored values are never rewritten). */
export function delegationLabel(
  governorate: string | null | undefined,
  value: string | null | undefined,
  locale: AppLocale,
): string {
  const raw = (value ?? '').trim()
  if (locale !== 'ar' || !raw) return raw
  return matchDelegation(governorate, raw)?.ar ?? raw
}
