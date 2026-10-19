export type ShipperDivision = {
  id: number
  name: string
  level: number
  parent_id: number | null
}

export type DivisionMatch = {
  division: ShipperDivision
  confident: boolean
}

export function foldName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/\b(gouvernorat|governorate|delegation|délégation|cite|cité)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j]
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + cost)
      prev = tmp
    }
  }
  return row[b.length] ?? 0
}

export function matchDivision(name: string | null | undefined, options: ShipperDivision[]): DivisionMatch | null {
  const raw = (name ?? '').trim()
  if (!raw || options.length === 0) return null
  const exact = options.find((d) => d.name === raw)
  if (exact) return { division: exact, confident: true }
  const folded = foldName(raw)
  const foldedHit = options.find((d) => foldName(d.name) === folded)
  if (foldedHit) return { division: foldedHit, confident: true }

  let best: { division: ShipperDivision; distance: number } | null = null
  for (const option of options) {
    const distance = levenshtein(folded, foldName(option.name))
    if (!best || distance < best.distance) best = { division: option, distance }
  }
  if (!best) return null
  const target = foldName(best.division.name)
  const limit = target.length <= 5 ? 1 : 2
  if (best.distance <= limit) return { division: best.division, confident: true }
  return { division: best.division, confident: false }
}

export type AddressResolution = {
  division1: string | null
  division2: string | null
  needsDelegation: boolean
}

export function resolveShipperAddress(args: {
  governorate: string | null | undefined
  city: string | null | undefined
  storedDivision2?: string | null
  level1: ShipperDivision[]
  level2ByParent: Map<number, ShipperDivision[]>
}): AddressResolution {
  const gov = matchDivision(args.governorate, args.level1)
  if (!gov?.confident) {
    return { division1: null, division2: null, needsDelegation: true }
  }
  const children = args.level2ByParent.get(gov.division.id) ?? []
  const stored = matchDivision(args.storedDivision2, children)
  if (stored?.confident) {
    return { division1: gov.division.name, division2: stored.division.name, needsDelegation: false }
  }
  const city = matchDivision(args.city, children)
  if (city?.confident) {
    return { division1: gov.division.name, division2: city.division.name, needsDelegation: false }
  }
  return { division1: gov.division.name, division2: null, needsDelegation: true }
}
