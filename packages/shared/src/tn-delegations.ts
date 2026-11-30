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

/**
 * Is the delivery zone complete for confirming an order? A gouvernorat of the list AND a délégation of that gouvernorat
 * (free text is not accepted). `elsewhere` / `notInList` come from {@link checkDelegation}.
 */
export type ConfirmZoneCheck =
  | { kind: 'ok' }
  | { kind: 'governorate' }
  | { kind: 'delegation' }
  | Exclude<DelegationCheck, { kind: 'ok' }>

export function confirmZoneCheck(governorate: string | null | undefined, value: string | null | undefined): ConfirmZoneCheck {
  const gov = canonicalGovernorate(governorate)
  if (!gov) return { kind: 'governorate' }
  const raw = (value ?? '').trim()
  if (!foldGeoName(raw) || raw === '-') return { kind: 'delegation' }
  return checkDelegation(gov, raw)
}

const GOV_WORDS = /^(gouvernorat|governorate|wilaya|gov)\s+(de\s+|d\s+|of\s+)?/

/** « Gouvernorat de Sfax » / « Sfax Governorate » → « Sfax » for the gouvernorat lookup only. */
function govText(value: string | null | undefined): string {
  return foldGeoName(value)
    .replace(GOV_WORDS, '')
    .replace(/\s+(governorate|gouvernorat)$/, '')
    .trim()
}

const GENERIC_DELEGATION_TEXT = new Set(['medina', 'ville', 'centre ville', 'centre'])

type ZoneCandidate = { governorate: string; delegation: string }

/** Délégations of the list whose name (or Arabic name) is exactly `value`; aliases only when `allowAlias`. */
function delegationMatches(value: string, governorate: string | null, allowAlias: boolean): ZoneCandidate[] {
  const key = foldGeoName(value)
  if (!key) return []
  const govs = governorate ? [governorate] : Object.keys(TN_DELEGATIONS)
  const alias = allowAlias ? DELEGATION_ALIASES[key] : undefined
  const out: ZoneCandidate[] = []
  for (const gov of govs) {
    for (const [name, ar] of TN_DELEGATIONS[gov] ?? []) {
      if (foldGeoName(name) === key || ar === value.trim() || (alias && name === alias)) {
        out.push({ governorate: gov, delegation: name })
      }
    }
  }
  return out
}

/**
 * Detects the gouvernorat + délégation of a store address (Shopify / WooCommerce) against the official list, accents
 * and case ignored. Only a certain answer is returned: a délégation that sits in another gouvernorat than the one
 * given, an ambiguous name (« Médina » exists in many gouvernorats) or free text gives `null` for that part, so the
 * agent picks it. Never a guess.
 */
export function detectTnZone(input: {
  city?: string | null
  province?: string | null
  address1?: string | null
  address2?: string | null
}): { governorate: string | null; delegation: string | null } {
  const fromProvince = canonicalGovernorate(govText(input.province))
  const fromCity = canonicalGovernorate(govText(input.city))
  let governorate = fromProvince ?? fromCity
  // The texts a délégation can be read from: the city, then whole comma-separated parts of the address lines.
  const texts = [
    input.city ?? '',
    ...[input.address2, input.address1].flatMap((a) => (a ?? '').split(/[,;\n/]+/)),
  ]
    .map((t) => t.trim())
    .filter(Boolean)
  let delegation: string | null = null
  for (const text of texts) {
    // A text that only repeats the gouvernorat (« Ariana ») is not a délégation on its own: plain list names only.
    const repeatsGov = governorate != null && foldGeoName(text) === foldGeoName(governorate)
    // Without a gouvernorat, a generic word (« Médina » exists in most cities) says nothing.
    if (!governorate && GENERIC_DELEGATION_TEXT.has(foldGeoName(text))) continue
    const matches = delegationMatches(text, governorate, !repeatsGov)
    if (matches.length === 1) {
      delegation = matches[0].delegation
      governorate = governorate ?? matches[0].governorate
      break
    }
    if (matches.length > 1) continue // same name in several délégations: ambiguous
    if (governorate) {
      // Known gouvernorat but this text is a délégation of another one: the address contradicts itself, say nothing.
      if (text === (input.city ?? '').trim() && delegationMatches(text, null, true).length > 0) break
    }
  }
  return { governorate, delegation }
}
