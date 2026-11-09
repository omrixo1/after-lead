/**
 * WMS Structure (form-based, no drawing): Warehouse > Zone > Aisle > Rack > Level > Bin.
 * Pure helpers shared by the API, the web app and the staff app.
 */

export type WarehouseRackType =
  | 'SHELVING'
  | 'PALLET_RACK'
  | 'FLOOR_AREA'
  | 'BIN_WALL'
  | 'CLOTHING_RAIL'
  | 'DRAWER_CABINET'
  | 'COLD_STORAGE'
  | 'SECURE_CAGE'
  | 'RETURNS_AREA'
  | 'CUSTOM'

export const WAREHOUSE_RACK_TYPES: readonly WarehouseRackType[] = [
  'SHELVING',
  'PALLET_RACK',
  'FLOOR_AREA',
  'BIN_WALL',
  'CLOTHING_RAIL',
  'DRAWER_CABINET',
  'COLD_STORAGE',
  'SECURE_CAGE',
  'RETURNS_AREA',
  'CUSTOM',
]

export const DEFAULT_STRUCTURE_NAMING_RULE = '{aisle}-{rack}-{level}-{bin}'

export const STRUCTURE_LIMITS = {
  racks: 50,
  levels: 20,
  bins: 50,
  total: 2000,
  aisleMaxLength: 3,
  ruleMaxLength: 60,
  capacityMax: 1_000_000,
} as const

export type StructureCodeParts = {
  aisle: string
  rack: number
  level: number
  bin: number
  /** Zone name; the {zone} token uses its first letters. */
  zone?: string | null
}

const RULE_TOKENS = ['aisle', 'rack', 'level', 'bin', 'zone'] as const
const REQUIRED_TOKENS = ['aisle', 'rack', 'level', 'bin'] as const
const TOKEN_RE = /\{([a-zA-Z]+)\}/g
const SEPARATORS = '-_./'

export type StructureNamingRuleError =
  | 'EMPTY'
  | 'TOO_LONG'
  | 'UNKNOWN_TOKEN'
  | 'MISSING_TOKEN'
  | 'INVALID_CHARS'

export function normalizeAisle(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, STRUCTURE_LIMITS.aisleMaxLength)
}

/** "Réserve" → "RES", "Retours B" → "RET". Empty when no zone. */
export function structureZoneCode(name?: string | null): string {
  if (!name) return ''
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3)
}

export function validateStructureNamingRule(rule: string): StructureNamingRuleError | null {
  const value = rule.trim()
  if (!value) return 'EMPTY'
  if (value.length > STRUCTURE_LIMITS.ruleMaxLength) return 'TOO_LONG'
  const found = new Set<string>()
  for (const m of value.matchAll(TOKEN_RE)) {
    const token = m[1]!.toLowerCase()
    if (!(RULE_TOKENS as readonly string[]).includes(token)) return 'UNKNOWN_TOKEN'
    found.add(token)
  }
  for (const token of REQUIRED_TOKENS) {
    if (!found.has(token)) return 'MISSING_TOKEN'
  }
  const literal = value.replace(TOKEN_RE, '')
  if (!/^[A-Za-z0-9._/-]*$/.test(literal)) return 'INVALID_CHARS'
  return null
}

function collapseSeparators(code: string): string {
  let out = ''
  for (const ch of code) {
    const prev = out[out.length - 1]
    if (SEPARATORS.includes(ch) && prev !== undefined && SEPARATORS.includes(prev)) continue
    out += ch
  }
  while (out && SEPARATORS.includes(out[0]!)) out = out.slice(1)
  while (out && SEPARATORS.includes(out[out.length - 1]!)) out = out.slice(0, -1)
  return out
}

/** A-01-2-03 with the default rule: rack 2 digits, level as-is, bin 2 digits. */
export function formatStructureCode(rule: string, parts: StructureCodeParts): string {
  const aisle = normalizeAisle(parts.aisle) || 'A'
  const rack = String(Math.max(1, Math.floor(parts.rack))).padStart(2, '0')
  const level = String(Math.max(1, Math.floor(parts.level)))
  const bin = String(Math.max(1, Math.floor(parts.bin))).padStart(2, '0')
  const zone = structureZoneCode(parts.zone)
  const code = (rule.trim() || DEFAULT_STRUCTURE_NAMING_RULE).replace(
    TOKEN_RE,
    (whole, token: string) => {
      switch (token.toLowerCase()) {
        case 'aisle':
          return aisle
        case 'rack':
          return rack
        case 'level':
          return level
        case 'bin':
          return bin
        case 'zone':
          return zone
        default:
          return whole
      }
    },
  )
  return collapseSeparators(code.toUpperCase())
}

export function structureLocationBarcode(code: string): string {
  return `LOC-${code.replace(/[^A-Z0-9]/gi, '').toUpperCase()}`
}

export type RackPlanInput = {
  aisle: string
  rackCount: number
  levels: number
  binsPerLevel: number
  /** First rack number (existing racks of the aisle + 1). */
  startRack: number
  rule: string
  zone?: string | null
}

export type PlannedSlot = {
  aisle: string
  rackNo: number
  levelNo: number
  binNo: number
  code: string
}

export type RackPlanError =
  | 'AISLE_REQUIRED'
  | 'RACKS_RANGE'
  | 'LEVELS_RANGE'
  | 'BINS_RANGE'
  | 'TOO_MANY'
  | 'CAPACITY_RANGE'

function intInRange(v: number, min: number, max: number) {
  return Number.isInteger(v) && v >= min && v <= max
}

export function validateRackPlan(input: {
  aisle: string
  rackCount: number
  levels: number
  binsPerLevel: number
  capacity?: number | null
}): RackPlanError | null {
  if (!normalizeAisle(input.aisle)) return 'AISLE_REQUIRED'
  if (!intInRange(input.rackCount, 1, STRUCTURE_LIMITS.racks)) return 'RACKS_RANGE'
  if (!intInRange(input.levels, 1, STRUCTURE_LIMITS.levels)) return 'LEVELS_RANGE'
  if (!intInRange(input.binsPerLevel, 1, STRUCTURE_LIMITS.bins)) return 'BINS_RANGE'
  if (input.rackCount * input.levels * input.binsPerLevel > STRUCTURE_LIMITS.total) return 'TOO_MANY'
  if (
    input.capacity != null &&
    !intInRange(input.capacity, 1, STRUCTURE_LIMITS.capacityMax)
  ) {
    return 'CAPACITY_RANGE'
  }
  return null
}

/** Racks × levels × bins, in rack → level → bin order. */
export function planRackSlots(input: RackPlanInput): PlannedSlot[] {
  const aisle = normalizeAisle(input.aisle)
  const out: PlannedSlot[] = []
  for (let r = 0; r < input.rackCount; r++) {
    const rackNo = input.startRack + r
    for (let levelNo = 1; levelNo <= input.levels; levelNo++) {
      for (let binNo = 1; binNo <= input.binsPerLevel; binNo++) {
        out.push({
          aisle,
          rackNo,
          levelNo,
          binNo,
          code: formatStructureCode(input.rule, {
            aisle,
            rack: rackNo,
            level: levelNo,
            bin: binNo,
            zone: input.zone,
          }),
        })
      }
    }
  }
  return out
}

/** A=1, B=2 … Z=26, AA=27; numeric aisles use their value. */
export function aisleOrdinal(aisle: string): number {
  const a = normalizeAisle(aisle)
  if (!a) return 0
  if (/^\d+$/.test(a)) return Number.parseInt(a, 10)
  let n = 0
  for (const ch of a) {
    const code = ch.charCodeAt(0)
    if (code >= 65 && code <= 90) n = n * 26 + (code - 64)
    else n = n * 10 + (code - 48)
  }
  return n
}

export type PathSlot = { aisle: string; rackNo: number; levelNo: number; binNo: number }

/**
 * Serpentine walk: aisles in order; odd aisles racks ascending, even aisles
 * descending; then level, then bin.
 */
export function compareStructurePath(a: PathSlot, b: PathSlot): number {
  const oa = aisleOrdinal(a.aisle)
  const ob = aisleOrdinal(b.aisle)
  if (oa !== ob) return oa - ob
  if (a.aisle !== b.aisle) return a.aisle < b.aisle ? -1 : 1
  if (a.rackNo !== b.rackNo) {
    return oa % 2 === 0 ? b.rackNo - a.rackNo : a.rackNo - b.rackNo
  }
  if (a.levelNo !== b.levelNo) return a.levelNo - b.levelNo
  return a.binNo - b.binNo
}

export type DetectedSlotSource = 'rule' | 'legacy'
export type DetectedSlot = PathSlot & { source: DetectedSlotSource }

/** Highest rack / bin numbers accepted when attaching an existing code to the structure. */
export const ORGANIZE_LIMITS = { rack: 99, bin: 99 } as const

const SEGMENT_SPLIT_RE = /[-_./]+/

/** "3" → 3, "C" → 3, "AA" → 27 (old designer used letters for levels). */
function parseLevelToken(token: string): number | null {
  if (/^\d{1,2}$/.test(token)) return Number.parseInt(token, 10)
  if (/^[A-Z]{1,2}$/.test(token)) {
    let n = 0
    for (const ch of token) n = n * 26 + (ch.charCodeAt(0) - 64)
    return n
  }
  return null
}

export function structureSlotInRange(slot: PathSlot): boolean {
  return (
    slot.aisle.length > 0 &&
    slot.rackNo >= 1 &&
    slot.rackNo <= ORGANIZE_LIMITS.rack &&
    slot.levelNo >= 1 &&
    slot.levelNo <= STRUCTURE_LIMITS.levels &&
    slot.binNo >= 1 &&
    slot.binNo <= ORGANIZE_LIMITS.bin
  )
}

function ruleRegex(rule: string): { re: RegExp; order: string[] } {
  const order: string[] = []
  let source = ''
  let last = 0
  const value = rule.trim() || DEFAULT_STRUCTURE_NAMING_RULE
  for (const m of value.matchAll(TOKEN_RE)) {
    source += value.slice(last, m.index).replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')
    const token = m[1]!.toLowerCase()
    order.push(token)
    switch (token) {
      case 'aisle':
        source += '([A-Z0-9]{1,3}?)'
        break
      case 'zone':
        source += '([A-Z0-9]{0,3}?)'
        break
      default:
        source += '(\\d{1,3})'
    }
    last = (m.index ?? 0) + m[0].length
  }
  source += value.slice(last).replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')
  return { re: new RegExp(`^${source}$`), order }
}

/**
 * Best-effort position for an existing code: the tenant rule first (A-01-2-03), then the
 * old layout designer (zone-aisle-bay-LEVEL-position, e.g. A-A-01-B-1) and short
 * aisle-rack-level(-bin) codes. Returns null when nothing fits.
 */
export function detectStructureSlot(
  code: string,
  rule: string = DEFAULT_STRUCTURE_NAMING_RULE,
): DetectedSlot | null {
  const value = code.trim().toUpperCase()
  if (!value) return null
  const { re, order } = ruleRegex(rule)
  const m = re.exec(value)
  if (m) {
    const get = (token: string) => m[order.indexOf(token) + 1] ?? ''
    const slot = {
      aisle: normalizeAisle(get('aisle')),
      rackNo: Number.parseInt(get('rack'), 10),
      levelNo: Number.parseInt(get('level'), 10),
      binNo: Number.parseInt(get('bin'), 10),
    }
    if (structureSlotInRange(slot)) return { ...slot, source: 'rule' }
  }

  const parts = value.split(SEGMENT_SPLIT_RE).filter(Boolean)
  let slot: PathSlot | null = null
  const isAisle = (s: string) => /^[A-Z0-9]{1,3}$/.test(s) && /[A-Z]/.test(s)
  const isNum = (s: string) => /^\d{1,3}$/.test(s)
  if (parts.length === 5 && /^[A-Z0-9]{1,3}$/.test(parts[0]!) && isAisle(parts[1]!) && isNum(parts[2]!) && isNum(parts[4]!)) {
    const level = parseLevelToken(parts[3]!)
    if (level != null) {
      slot = { aisle: parts[1]!, rackNo: Number(parts[2]), levelNo: level, binNo: Number(parts[4]) }
    }
  } else if (parts.length === 4 && isAisle(parts[0]!) && isNum(parts[1]!) && isNum(parts[3]!)) {
    const level = parseLevelToken(parts[2]!)
    if (level != null) {
      slot = { aisle: parts[0]!, rackNo: Number(parts[1]), levelNo: level, binNo: Number(parts[3]) }
    }
  } else if (parts.length === 3 && isAisle(parts[0]!) && isNum(parts[1]!)) {
    const level = parseLevelToken(parts[2]!)
    if (level != null) slot = { aisle: parts[0]!, rackNo: Number(parts[1]), levelNo: level, binNo: 1 }
  }
  if (slot && structureSlotInRange(slot)) return { ...slot, source: 'legacy' }
  return null
}

/** Zone names compare without case, accents or extra spaces ("  stockage " = "Stockage"). */
export function structureZoneKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

export type PathLocation = {
  code: string
  sortOrder?: number | null
  slot?: PathSlot | null
}

/** Structured bins first (serpentine), then other locations by sortOrder / code. */
export function comparePickPath(a: PathLocation, b: PathLocation): number {
  if (a.slot && b.slot) {
    const c = compareStructurePath(a.slot, b.slot)
    if (c !== 0) return c
  } else if (a.slot) {
    return -1
  } else if (b.slot) {
    return 1
  } else {
    const sa = a.sortOrder ?? 0
    const sb = b.sortOrder ?? 0
    if (sa !== sb) return sa - sb
  }
  return a.code.localeCompare(b.code, 'en', { numeric: true })
}

export type StructureBinFill = 'empty' | 'partial' | 'full' | 'over'
export type StructureRowFill = 'empty' | 'partial' | 'full'

export function structureBinFill(
  onHand: number,
  capacity: number | null | undefined,
): StructureBinFill {
  if (onHand <= 0) return 'empty'
  if (capacity == null || capacity <= 0) return 'partial'
  if (onHand > capacity) return 'over'
  if (onHand >= capacity) return 'full'
  return 'partial'
}

export type StructureRowStats = {
  bins: number
  onHand: number
  /** Sum of known bin capacities (0 when none set). */
  capacity: number
  emptyBins: number
  fullBins: number
}

export function structureRowFill(stats: StructureRowStats): {
  fill: StructureRowFill
  percent: number
} {
  if (stats.bins <= 0 || stats.onHand <= 0) return { fill: 'empty', percent: 0 }
  const percent =
    stats.capacity > 0
      ? Math.min(100, Math.round((stats.onHand / stats.capacity) * 100))
      : Math.round(((stats.bins - stats.emptyBins) / stats.bins) * 100)
  const full = stats.fullBins >= stats.bins || (stats.capacity > 0 && stats.onHand >= stats.capacity)
  return { fill: full ? 'full' : 'partial', percent: full ? 100 : Math.max(1, percent) }
}

export type PutawayCandidate = {
  locationId: string
  code: string
  areaId: string | null
  slot: PathSlot | null
  sortOrder?: number | null
  /** All products in the bin. */
  onHand: number
  capacity: number | null
  /** Units of the product being put away already in the bin. */
  productQty: number
}

export type PutawayChoiceReason = 'SAME_PRODUCT' | 'NEAREST_EMPTY' | 'FIRST_EMPTY'

export type PutawayChoice = { locationId: string; code: string; reason: PutawayChoiceReason }

/**
 * 1) a bin already holding the product, with room;
 * 2) the empty bin closest (path order) to that product's bin, in the same zone;
 * 3) the first empty bin in path order. Capacity is respected when set.
 */
export function choosePutawayLocation(
  candidates: PutawayCandidate[],
  qty: number,
): PutawayChoice | null {
  const sorted = [...candidates].sort(comparePickPath)
  const fits = (c: PutawayCandidate) =>
    c.capacity == null || c.capacity <= 0 || c.onHand + qty <= c.capacity
  const pick = (c: PutawayCandidate, reason: PutawayChoiceReason): PutawayChoice => ({
    locationId: c.locationId,
    code: c.code,
    reason,
  })

  const same = sorted.find((c) => c.productQty > 0 && fits(c))
  if (same) return pick(same, 'SAME_PRODUCT')

  const empties = sorted
    .map((c, index) => ({ c, index }))
    .filter(({ c }) => c.onHand <= 0 && fits(c))
  const anchorIndex = sorted.findIndex((c) => c.productQty > 0)
  if (anchorIndex >= 0) {
    const anchor = sorted[anchorIndex]!
    const distance = (e: { c: PutawayCandidate; index: number }) =>
      anchor.slot && e.c.slot
        ? Math.abs(aisleOrdinal(anchor.slot.aisle) - aisleOrdinal(e.c.slot.aisle)) * 1_000_000 +
          Math.abs(anchor.slot.rackNo - e.c.slot.rackNo) * 10_000 +
          Math.abs(anchor.slot.levelNo - e.c.slot.levelNo) * 100 +
          Math.abs(anchor.slot.binNo - e.c.slot.binNo)
        : Math.abs(e.index - anchorIndex) * 1_000_000_000
    let best: { c: PutawayCandidate; index: number } | null = null
    for (const e of empties) {
      if (e.c.areaId !== anchor.areaId) continue
      if (!best || distance(e) < distance(best)) best = e
    }
    if (best) return pick(best.c, 'NEAREST_EMPTY')
  }
  const first = empties[0]
  return first ? pick(first.c, 'FIRST_EMPTY') : null
}

/** Runtime markers so type-only imports pass check-shared-exports. */
export const WarehouseRackType = null as unknown as WarehouseRackType
export const StructureCodeParts = null as unknown as StructureCodeParts
export const StructureNamingRuleError = null as unknown as StructureNamingRuleError
export const RackPlanInput = null as unknown as RackPlanInput
export const PlannedSlot = null as unknown as PlannedSlot
export const RackPlanError = null as unknown as RackPlanError
export const PathSlot = null as unknown as PathSlot
export const DetectedSlot = null as unknown as DetectedSlot
export const DetectedSlotSource = null as unknown as DetectedSlotSource
export const PathLocation = null as unknown as PathLocation
export const StructureBinFill = null as unknown as StructureBinFill
export const StructureRowFill = null as unknown as StructureRowFill
export const StructureRowStats = null as unknown as StructureRowStats
export const PutawayCandidate = null as unknown as PutawayCandidate
export const PutawayChoiceReason = null as unknown as PutawayChoiceReason
export const PutawayChoice = null as unknown as PutawayChoice
