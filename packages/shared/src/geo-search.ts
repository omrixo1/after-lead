import { governorateLabel } from './governorates.js'
import { canonicalGovernorate, TN_DELEGATIONS } from './tn-delegations.js'

import { applyGeoAliases } from './geo-aliases.js'
import { GEO_STOPWORDS, geoSkeleton, geoTokens, nameTokenVariants, withoutFusedArticle } from './geo-normalize.js'
import { TN_LOCALITIES } from './tn-localities-data.js'

export type GeoPlaceKind = 'locality' | 'delegation' | 'governorate'

/** One place of the search: what the address card fills in when the agent picks it. */
export type GeoPlace = {
  kind: GeoPlaceKind
  /** Localité (null for a délégation / gouvernorat). */
  locality: string | null
  localityAr: string | null
  /** Délégation of the reference list (null for a gouvernorat). */
  delegation: string | null
  delegationAr: string | null
  governorate: string
  governorateAr: string | null
  /** Code postal (4 digits) when La Poste lists one for this place. */
  zip: string | null
}

type Tok = { t: string; alt: string | null; sk: string; skAlt: string | null }

type Entry = {
  place: GeoPlace
  /** Spellings of the name (French joined / split, Arabic), each a token list. */
  names: Tok[][]
  /** Tokens of the délégation / gouvernorat it belongs to. */
  ctx: Tok[]
  /** Folded name, for ties. */
  len: number
  /** Only generic words (« Médina », « Cité 2 »): never a guess on its own. */
  generic: boolean
}

const GENERIC = new Set(['medina', 'mdina', 'cite', 'hay', 'nord', 'sud', 'est', 'ouest', 'centre', 'residence', 'nouvelle', 'jadida', 'مدينه', 'حي'])

function tok(t: string): Tok {
  const alt = withoutFusedArticle(t)
  return { t, alt, sk: geoSkeleton(t), skAlt: alt ? geoSkeleton(alt) : null }
}

const meaningful = (t: string) => !GEO_STOPWORDS.has(t) && (t.length > 1 || /\d/.test(t))

function nameToks(name: string | null | undefined): Tok[][] {
  if (!name) return []
  return nameTokenVariants(name)
    .map((v) => v.filter(meaningful).map(tok))
    .filter((v) => v.length > 0)
}

function queryToks(q: string): Tok[] {
  return geoTokens(applyGeoAliases(geoTokens(q).join(' ')))
    .filter(meaningful)
    .map(tok)
}

let index: Entry[] | null = null

/** Every gouvernorat, délégation and localité of the reference data (built once, kept in memory). */
export function geoIndex(): Entry[] {
  if (index) return index
  const build = buildGeoIndex()
  let step = build.next()
  while (!step.done) step = build.next()
  return step.value
}

/** Same index, built in short slices so the page keeps painting (about 8 ms of work, then yield). */
export async function prepareGeoIndex(): Promise<void> {
  const build = buildGeoIndex()
  let sliceEnd = Date.now() + 8
  // A synchronous search meanwhile builds the index itself: stop as soon as it exists.
  while (!index && !build.next().done) {
    if (Date.now() < sliceEnd) continue
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    sliceEnd = Date.now() + 8
  }
}

/** Yields after each délégation; sets and returns the index at the end. */
function* buildGeoIndex(): Generator<void, Entry[]> {
  const out: Entry[] = []
  const add = (place: GeoPlace, name: string, ar: string | null, ctxNames: Array<string | null>) => {
    const names = [...nameToks(name), ...nameToks(ar)]
    if (!names.length) return
    const ctx = ctxNames.flatMap((n) => nameToks(n).flat())
    const generic = names.every((v) => v.every((x) => GENERIC.has(x.t) || /^\d+$/.test(x.t)))
    out.push({ place, names, ctx, len: name.length, generic })
  }
  for (const gov of Object.keys(TN_DELEGATIONS)) {
    const govAr = governorateLabel(gov, 'ar')
    const governorateAr = govAr && govAr !== gov ? govAr : null
    add(
      { kind: 'governorate', locality: null, localityAr: null, delegation: null, delegationAr: null, governorate: gov, governorateAr, zip: null },
      gov,
      governorateAr,
      [],
    )
    for (const [del, delAr] of TN_DELEGATIONS[gov]) {
      const locs = TN_LOCALITIES[`${gov}|${del}`] ?? []
      const delKey = geoTokens(del).join(' ')
      // The délégation's own post office (locality of the same name), else its only code postal.
      const zips = [...new Set(locs.map((l) => l[1]).filter((z): z is string => Boolean(z)))]
      const own = locs.find((l) => l[1] && geoTokens(l[0]).join(' ') === delKey)?.[1] ?? null
      add(
        { kind: 'delegation', locality: null, localityAr: null, delegation: del, delegationAr: delAr, governorate: gov, governorateAr, zip: own ?? (zips.length === 1 ? zips[0] : null) },
        del,
        delAr,
        [gov, governorateAr],
      )
      for (const [name, zip, ar] of locs) {
        add(
          { kind: 'locality', locality: name, localityAr: ar ?? null, delegation: del, delegationAr: delAr, governorate: gov, governorateAr, zip },
          name,
          ar ?? null,
          [del, delAr, gov, governorateAr],
        )
      }
      yield
    }
  }
  index = out
  return out
}

/** How well a query word matches a place word: 3 exact, 2 same skeleton, prefixes while typing. */
function wordScore(q: Tok, e: Tok, typing: boolean): number {
  if (q.t === e.t || q.t === e.alt || (q.alt != null && q.alt === e.t)) return 3
  if (/^\d+$/.test(q.t) || /^\d+$/.test(e.t)) return 0
  if (q.sk.length >= 2 && (q.sk === e.sk || q.sk === e.skAlt || (q.skAlt != null && q.skAlt === e.sk))) return 2
  if (!typing) return 0
  if (q.t.length >= 2 && (e.t.startsWith(q.t) || (e.alt?.startsWith(q.t) ?? false))) return 1.6
  if (q.t.length >= 3 && q.sk.length >= 2 && e.sk.startsWith(q.sk)) return 1
  return 0
}

function bestIn(q: Tok, toks: Tok[], typing: boolean): { score: number; at: number } {
  let score = 0
  let at = -1
  toks.forEach((e, i) => {
    const s = wordScore(q, e, typing)
    if (s > score) {
      score = s
      at = i
    }
  })
  return { score, at }
}

const KIND_RANK: Record<GeoPlaceKind, number> = { governorate: 0.6, delegation: 0.4, locality: 0 }

/** Places matching what the agent types: every word must match the name, its délégation / gouvernorat or the code postal. */
function typedScore(e: Entry, qs: Tok[]): number {
  let best = 0
  for (const name of e.names) {
    const used = new Map<number, number>()
    let score = 0
    let onName = 0
    let onZip = 0
    let ok = true
    for (const q of qs) {
      const n = bestIn(q, name, true)
      if (n.score > 0) {
        score += n.score
        used.set(n.at, Math.max(used.get(n.at) ?? 0, n.score))
        onName += 1
        continue
      }
      const c = bestIn(q, e.ctx, true)
      if (c.score > 0) {
        score += c.score * 0.55
        continue
      }
      if (/^\d{2,4}$/.test(q.t) && e.place.zip?.startsWith(q.t)) {
        score += 2
        onZip += 1
        continue
      }
      ok = false
      break
    }
    // A code postal alone lists its localités; otherwise at least one word must be the place's own name.
    if (!ok || (onName === 0 && onZip < qs.length)) continue
    // Name covered, weighted by how exactly each of its words matched (an exact « Marsa » beats a look-alike).
    const coverage = [...used.values()].reduce((a, b) => a + b, 0) / (3 * name.length)
    const full = used.size === name.length
    const total = score + coverage * 2 + (full ? KIND_RANK[e.place.kind] : 0) + (e.place.zip ? 0.2 : 0)
    if (total > best) best = total
  }
  return best
}

/** Places named in a free text (the address as the customer typed it): every word of the name must appear. */
function guessScore(e: Entry, qs: Tok[], zips: Set<string>): number {
  let best = 0
  for (const name of e.names) {
    let score = 0
    let ok = true
    const taken = new Set<number>()
    for (const w of name) {
      const hit = bestIn(w, qs, false)
      if (hit.score === 0) {
        ok = false
        break
      }
      score += hit.score
      taken.add(hit.at)
    }
    if (!ok) continue
    // Words of the text not used by the name that confirm its délégation / gouvernorat (each word counted once).
    const ctxHits = qs.filter((q, i) => !taken.has(i) && bestIn(q, e.ctx, false).score > 0).length
    if (e.generic && ctxHits === 0) continue
    const total = score + ctxHits * 1.5 + (e.place.zip && zips.has(e.place.zip) ? 4 : 0) + (e.place.zip ? 0.1 : 0)
    if (total > best) best = total
  }
  return best
}

const placeKey = (p: GeoPlace) => `${p.kind}|${p.governorate}|${p.delegation ?? ''}|${(p.locality ?? '').toLowerCase()}|${p.zip ?? ''}`

export type GeoHit = { place: GeoPlace; score: number }

function scoredPlaces(q: string, mode: 'typed' | 'guess', keep?: (e: Entry) => boolean): GeoHit[] {
  const qs = queryToks(q)
  if (!qs.length) return []
  const zips = new Set(geoTokens(q).filter((t) => /^\d{4}$/.test(t)))
  const scored: Array<{ e: Entry; s: number }> = []
  for (const e of geoIndex()) {
    if (keep && !keep(e)) continue
    const s = mode === 'guess' ? guessScore(e, qs, zips) : typedScore(e, qs)
    if (s > 0) scored.push({ e, s })
  }
  scored.sort((a, b) => b.s - a.s || a.e.len - b.e.len)
  const seen = new Set<string>()
  const out: GeoHit[] = []
  for (const { e, s } of scored) {
    const k = placeKey(e.place)
    if (seen.has(k)) continue
    seen.add(k)
    out.push({ place: e.place, score: s })
  }
  return out
}

/**
 * Search the Tunisian places. `typed`: what the agent types in the address search (prefixes, every word must match).
 * `guess`: the customer's raw address, best (most specific) place first.
 */
export function searchGeo(q: string, opts: { limit?: number; mode?: 'typed' | 'guess' } = {}): GeoPlace[] {
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), 20)
  return scoredPlaces(q, opts.mode ?? 'typed')
    .slice(0, limit)
    .map((h) => h.place)
}

/** Same ranking as {@link searchGeo}, with scores (guess confidence, délégation grouping). */
export function searchGeoScored(q: string, opts: { limit?: number; mode?: 'typed' | 'guess' } = {}): GeoHit[] {
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), 40)
  return scoredPlaces(q, opts.mode ?? 'typed').slice(0, limit)
}

export type DelegationHit = {
  name: string
  ar: string
  governorate: string
  /** Localité that matched the query, when the hit is not the délégation's own name. */
  matchedLocality: string | null
}

function allDelegations(): DelegationHit[] {
  const out: DelegationHit[] = []
  for (const gov of Object.keys(TN_DELEGATIONS)) {
    for (const [name, ar] of TN_DELEGATIONS[gov]) {
      out.push({ name, ar, governorate: gov, matchedLocality: null })
    }
  }
  return out
}

/**
 * Délégations matching a typed query: accent / alias insensitive, and a localité name returns its délégation.
 * Empty query lists the pool (one gouvernorat, or every délégation).
 */
export function searchDelegations(
  q: string,
  opts: { governorate?: string | null; limit?: number } = {},
): DelegationHit[] {
  const govFilter = canonicalGovernorate(opts.governorate)
  const limit = opts.limit ?? 12
  const query = q.trim()
  if (!query) {
    const pool = allDelegations().filter((d) => !govFilter || d.governorate === govFilter)
    return opts.limit != null ? pool.slice(0, Math.max(opts.limit, 1)) : pool
  }
  const best = new Map<string, DelegationHit & { score: number; kind: GeoPlaceKind }>()
  for (const { place, score } of scoredPlaces(query, 'typed', (e) => Boolean(e.place.delegation) && (!govFilter || e.place.governorate === govFilter))) {
    if (!place.delegation) continue
    if (govFilter && place.governorate !== govFilter) continue
    const key = `${place.governorate}|${place.delegation}`
    const prev = best.get(key)
    const prefer =
      !prev ||
      score > prev.score ||
      (score === prev.score && place.kind === 'delegation' && prev.kind !== 'delegation')
    if (!prefer) continue
    best.set(key, {
      name: place.delegation,
      ar: place.delegationAr ?? place.delegation,
      governorate: place.governorate,
      matchedLocality: place.kind === 'locality' ? place.locality : null,
      score,
      kind: place.kind,
    })
  }
  return [...best.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, Math.max(limit, 1))
    .map(({ score: _s, kind: _k, ...hit }) => hit)
}

function queryIsGeneric(q: string): boolean {
  const qs = queryToks(q)
  return qs.length > 0 && qs.every((t) => GENERIC.has(t.t) || /^\d+$/.test(t.t))
}

function foldedIncludesName(q: string, name: string | null | undefined): boolean {
  if (!name) return false
  const n = foldName(name)
  if (!n) return false
  const hay = ` ${foldName(q)} `
  return hay.includes(` ${n} `)
}

function foldName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function nameEqualsGovernorate(name: string | null | undefined): boolean {
  if (!name) return false
  const folded = foldName(name)
  return Object.keys(TN_DELEGATIONS).some(
    (gov) => foldName(gov) === folded || foldName(governorateLabel(gov, 'ar') ?? '') === folded,
  )
}

/** Gouvernorat names (FR / AR) written as whole words in the customer's text. */
function namedGovernoratesInText(q: string): string[] {
  const found: string[] = []
  for (const gov of Object.keys(TN_DELEGATIONS)) {
    if (foldedIncludesName(q, gov) || foldedIncludesName(q, governorateLabel(gov, 'ar'))) found.push(gov)
  }
  return found
}

/** A délégation or localité whose own name (Latin or Arabic) is in the text, not merely the gouvernorat name. */
function specificPlaceNamed(q: string, place: GeoPlace): boolean {
  const qs = queryToks(q)
  for (const name of [place.locality, place.localityAr, place.delegation, place.delegationAr]) {
    if (!name || nameEqualsGovernorate(name)) continue
    for (const variant of nameToks(name)) {
      if (variant.length > 0 && variant.every((w) => bestIn(w, qs, false).score >= 2)) return true
    }
  }
  return false
}

/**
 * Confident gouvernorat + délégation from the customer's free text.
 * Null when the best guess is only a gouvernorat, the query is generic, two délégations score too close,
 * or the text names a gouvernorat that the guess would contradict without a more specific place.
 * With `governorate`, only a délégation of that gouvernorat named in the text is returned — never the first of the list.
 */
export function guessDeliveryZone(
  q: string,
  opts?: { governorate?: string | null },
): { governorate: string; delegation: string } | null {
  if (queryIsGeneric(q)) return null
  const govFilter = canonicalGovernorate(opts?.governorate)
  const hits = scoredPlaces(q, 'guess', govFilter ? (e) => e.place.governorate === govFilter : undefined).slice(0, 12)
  if (!hits.length) return null
  const top = hits[0]
  if (!top.place.delegation || top.score < 3) return null
  const key = `${top.place.governorate}|${top.place.delegation}`
  const rival = hits.find(
    (h) => h.place.delegation && `${h.place.governorate}|${h.place.delegation}` !== key,
  )
  const named =
    foldedIncludesName(q, top.place.delegation) ||
    foldedIncludesName(q, top.place.delegationAr) ||
    foldedIncludesName(q, top.place.locality) ||
    foldedIncludesName(q, top.place.localityAr)
  if (rival) {
    const clear = top.score >= rival.score + 1.2 || top.score >= rival.score * 1.18
    const namedLead = named && top.score >= rival.score + 0.8
    if (!clear && !namedLead) return null
  }
  const namedGovs = namedGovernoratesInText(q)
  const specific = specificPlaceNamed(q, top.place)
  if (govFilter) {
    if (top.place.governorate !== govFilter || !specific) return null
    return { governorate: govFilter, delegation: top.place.delegation }
  }
  if (namedGovs.length > 1) return null
  if (namedGovs.length > 0 && !namedGovs.includes(top.place.governorate) && !specific) return null
  // « Béja » names the gouvernorat; Béja Nord vs Béja Sud is a guess, so leave the fields empty.
  if (!specific && namedGovs.includes(top.place.governorate)) return null
  return { governorate: top.place.governorate, delegation: top.place.delegation }
}

/** Localités of one délégation of the reference list (empty when the pair is unknown). */
export function localitiesOf(
  governorate: string,
  delegation: string,
): ReadonlyArray<readonly [name: string, zip: string | null, ar?: string]> {
  return TN_LOCALITIES[`${governorate}|${delegation}`] ?? []
}
