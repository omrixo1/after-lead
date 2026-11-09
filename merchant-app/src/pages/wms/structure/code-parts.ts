import {
  DEFAULT_STRUCTURE_NAMING_RULE,
  formatStructureCode,
  normalizeAisle,
  structureZoneCode,
  type StructureCodeParts,
} from '@afterlead/shared'

export type CodePart = 'aisle' | 'rack' | 'level' | 'bin' | 'zone'
export type CodeSegment = { text: string; part: CodePart | null }

const TOKEN = /\{([a-zA-Z]+)\}/g
const SEPARATORS = '-_./'
const isSep = (ch: string | undefined) => ch !== undefined && SEPARATORS.includes(ch)

/**
 * Splits a location code into coloured parts following the naming rule
 * (`{aisle}-{rack}-{level}-{bin}` → A · 01 · 2 · 03). Falls back to one plain
 * segment whenever the split would not match `formatStructureCode`.
 */
export function codeSegments(rule: string, parts: StructureCodeParts): CodeSegment[] {
  const effective = rule.trim() || DEFAULT_STRUCTURE_NAMING_RULE
  const expected = formatStructureCode(effective, parts)
  const values: Record<CodePart, string> = {
    aisle: normalizeAisle(parts.aisle) || 'A',
    rack: String(Math.max(1, Math.floor(parts.rack))).padStart(2, '0'),
    level: String(Math.max(1, Math.floor(parts.level))),
    bin: String(Math.max(1, Math.floor(parts.bin))).padStart(2, '0'),
    zone: structureZoneCode(parts.zone),
  }

  const raw: CodeSegment[] = []
  let last = 0
  for (const m of effective.matchAll(TOKEN)) {
    const index = m.index ?? 0
    if (index > last) raw.push({ text: effective.slice(last, index).toUpperCase(), part: null })
    const key = m[1]!.toLowerCase() as CodePart
    raw.push(key in values ? { text: values[key], part: key } : { text: m[0].toUpperCase(), part: null })
    last = index + m[0].length
  }
  if (last < effective.length) raw.push({ text: effective.slice(last).toUpperCase(), part: null })

  const out: CodeSegment[] = []
  const lastChar = () => {
    const seg = out[out.length - 1]
    return seg ? seg.text[seg.text.length - 1] : undefined
  }
  for (const seg of raw) {
    if (!seg.text) continue
    if (seg.part) {
      out.push(seg)
      continue
    }
    let text = ''
    for (const ch of seg.text) {
      const prev = text ? text[text.length - 1] : lastChar()
      if (isSep(ch) && (prev === undefined || isSep(prev))) continue
      text += ch
    }
    if (text) out.push({ text, part: null })
  }
  while (out.length && !out[out.length - 1]!.part) {
    const tail = out[out.length - 1]!
    let text = tail.text
    while (text && isSep(text[text.length - 1])) text = text.slice(0, -1)
    if (text) {
      tail.text = text
      break
    }
    out.pop()
  }

  return out.map((s) => s.text).join('') === expected ? out : [{ text: expected, part: null }]
}
