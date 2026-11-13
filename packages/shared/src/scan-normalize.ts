import { parseScanRaw, type ParsedScanRaw } from './scan-parse.js'

/**
 * Normalisation des lectures scanner (DataWedge, Honeywell, douchette clavier, caméra) :
 * préfixe AIM, caractères de contrôle, GS1 (FNC1 / parenthèses), contrôle GTIN.
 * Pur et sans dépendance : partagé entre ops-app, merchant-app et backend.
 */

export const SCAN_SYMBOLOGIES = [
  'qr',
  'datamatrix',
  'code128',
  'gs1-128',
  'ean13',
  'ean8',
  'upca',
  'upce',
  'code39',
  'itf',
  'pdf417',
  'aztec',
  'codabar',
  'unknown',
] as const

export type ScanSymbology = (typeof SCAN_SYMBOLOGIES)[number]

export const SCAN_SOURCES = ['datawedge', 'honeywell', 'intent', 'wedge', 'camera', 'manual'] as const

export type ScanSource = (typeof SCAN_SOURCES)[number]

/** Séparateur GS1 (FNC1 transmis en GS, 0x1D). */
const GS = '\u001d'

const AIM_PREFIX_RE = /^\](?<code>[A-Za-z])(?<mod>[0-9A-Za-z])/

/** Identifiants AIM (ISO/IEC 15424) → symbologie ; `gs1` = données GS1 (FNC1 en tête). */
function symbologyFromAim(code: string, mod: string): { symbology: ScanSymbology; gs1: boolean } {
  switch (code) {
    case 'C':
      return mod === '1' ? { symbology: 'gs1-128', gs1: true } : { symbology: 'code128', gs1: false }
    case 'E':
      return mod === '4' ? { symbology: 'ean8', gs1: false } : { symbology: 'ean13', gs1: false }
    case 'd':
      return { symbology: 'datamatrix', gs1: mod === '2' }
    case 'Q':
      return { symbology: 'qr', gs1: mod === '3' }
    case 'A':
      return { symbology: 'code39', gs1: false }
    case 'I':
      return { symbology: 'itf', gs1: false }
    case 'L':
      return { symbology: 'pdf417', gs1: false }
    case 'z':
      return { symbology: 'aztec', gs1: false }
    case 'F':
      return { symbology: 'codabar', gs1: false }
    default:
      return { symbology: 'unknown', gs1: false }
  }
}

/** Honeywell codeId (sensible à la casse : d = EAN-13, D = EAN-8). */
const HONEYWELL_CODE_ID: Record<string, ScanSymbology> = {
  I: 'gs1-128',
  j: 'code128',
  s: 'qr',
  w: 'datamatrix',
  d: 'ean13',
  D: 'ean8',
  c: 'upca',
  E: 'upce',
  b: 'code39',
  e: 'itf',
  r: 'pdf417',
  z: 'aztec',
  a: 'codabar',
}

const LABEL_TYPE_MAP: Array<[RegExp, ScanSymbology]> = [
  [/GS1[-_ ]?128|EAN[-_ ]?128|UCC[-_ ]?128/i, 'gs1-128'],
  [/QR/i, 'qr'],
  [/DATA[-_ ]?MATRIX/i, 'datamatrix'],
  [/CODE[-_ ]?128/i, 'code128'],
  [/EAN[-_ ]?13/i, 'ean13'],
  [/EAN[-_ ]?8/i, 'ean8'],
  [/UPC[-_ ]?A/i, 'upca'],
  [/UPC[-_ ]?E/i, 'upce'],
  [/CODE[-_ ]?39/i, 'code39'],
  [/ITF|I2OF5|INTERLEAVED/i, 'itf'],
  [/PDF[-_ ]?417/i, 'pdf417'],
  [/AZTEC/i, 'aztec'],
  [/CODABAR/i, 'codabar'],
]

/**
 * Symbologie à partir du type renvoyé par le terminal :
 * DataWedge `LABEL-TYPE-EAN13`, Honeywell codeId (`d`, `j`…), expo-camera (`ean13`, `qr`…).
 */
export function symbologyFromLabelType(labelType: string | null | undefined): ScanSymbology {
  const t = labelType?.trim().replace(/^LABEL-TYPE-/i, '')
  if (!t) return 'unknown'
  if (t.length === 1) return HONEYWELL_CODE_ID[t] ?? 'unknown'
  for (const [re, sym] of LABEL_TYPE_MAP) {
    if (re.test(t)) return sym
  }
  return 'unknown'
}

/** Contrôle modulo 10 GTIN-8 / UPC-A (12) / EAN-13 / GTIN-14. */
export function isValidGtin(code: string): boolean {
  if (!/^(?:\d{8}|\d{12,14})$/.test(code)) return false
  const digits = code.split('').map(Number)
  const check = digits.pop() as number
  let sum = 0
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) {
    sum += digits[i] * w
  }
  return (10 - (sum % 10)) % 10 === check
}

/** GTIN normalisé sur 14 chiffres (zéros à gauche), ou null si invalide. */
export function toGtin14(code: string): string | null {
  return isValidGtin(code) ? code.padStart(14, '0') : null
}

type Gs1AiSpec = { fixed?: number; max?: number }

/** AIs utiles en entrepôt. Longueur fixe → pas de séparateur GS requis. */
const GS1_AI: Record<string, Gs1AiSpec> = {
  '00': { fixed: 18 },
  '01': { fixed: 14 },
  '02': { fixed: 14 },
  '10': { max: 20 },
  '11': { fixed: 6 },
  '12': { fixed: 6 },
  '13': { fixed: 6 },
  '15': { fixed: 6 },
  '16': { fixed: 6 },
  '17': { fixed: 6 },
  '20': { fixed: 2 },
  '21': { max: 20 },
  '22': { max: 20 },
  '30': { max: 8 },
  '37': { max: 8 },
  '240': { max: 30 },
  '241': { max: 30 },
  '400': { max: 30 },
  '401': { max: 30 },
  '410': { fixed: 13 },
  '413': { fixed: 13 },
  '414': { fixed: 13 },
  '420': { max: 20 },
  '7003': { fixed: 10 },
}

function gs1Spec(data: string, i: number): { ai: string; spec: Gs1AiSpec } | null {
  for (const len of [2, 3, 4]) {
    const ai = data.slice(i, i + len)
    if (GS1_AI[ai]) return { ai, spec: GS1_AI[ai] }
  }
  // 310n–369n : mesures (poids, volumes…) — 4 chiffres + 6 fixes.
  const ai4 = data.slice(i, i + 4)
  if (/^3[1-6]\d\d$/.test(ai4)) return { ai: ai4, spec: { fixed: 6 } }
  return null
}

/**
 * Parse une chaîne GS1 : forme brute (FNC1 = GS) ou lisible `(01)…(17)…`.
 * Renvoie null si la chaîne ne commence pas par un AI connu ; s'arrête au premier AI inconnu.
 */
export function parseGs1(input: string): Record<string, string> | null {
  const s = input.startsWith(GS) ? input.slice(1) : input
  if (/^\(\d{2,4}\)/.test(s)) {
    const out: Record<string, string> = {}
    for (const m of s.matchAll(/\((\d{2,4})\)([^(]*)/g)) {
      out[m[1]] = m[2].replace(new RegExp(GS, 'g'), '').trim()
    }
    return Object.keys(out).length ? out : null
  }

  const out: Record<string, string> = {}
  let i = 0
  while (i < s.length) {
    if (s[i] === GS) {
      i++
      continue
    }
    const hit = gs1Spec(s, i)
    if (!hit) break
    const start = i + hit.ai.length
    let value: string
    if (hit.spec.fixed) {
      value = s.slice(start, start + hit.spec.fixed)
      if (value.length < hit.spec.fixed) break
      i = start + hit.spec.fixed
    } else {
      const gsAt = s.indexOf(GS, start)
      const end = Math.min(gsAt === -1 ? s.length : gsAt, start + (hit.spec.max ?? 0))
      value = s.slice(start, end)
      i = end
    }
    out[hit.ai] = value
  }
  return Object.keys(out).length ? out : null
}

/** AAMMJJ GS1 → ISO `YYYY-MM-DD` (JJ=00 → dernier jour du mois). */
export function gs1DateToIso(yymmdd: string): string | null {
  const m = /^(\d{2})(\d{2})(\d{2})$/.exec(yymmdd)
  if (!m) return null
  const year = 2000 + Number(m[1])
  const month = Number(m[2])
  if (month < 1 || month > 12) return null
  const day = m[3] === '00' ? new Date(Date.UTC(year, month, 0)).getUTCDate() : Number(m[3])
  if (day < 1 || day > 31) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export type NormalizedScan = {
  /** Lecture telle que reçue (sans fin de ligne). */
  raw: string
  /** Valeur exploitable : sans préfixe AIM ni caractères de contrôle. */
  value: string
  symbology: ScanSymbology
  /** AIs GS1 si la lecture est un code GS1. */
  gs1: Record<string, string> | null
}

export type ScanHint = { labelType?: string | null }

/** Nettoie une lecture brute : fins de ligne, préfixe AIM, caractères de contrôle, GS1. */
export function normalizeScan(input: string, hint: ScanHint = {}): NormalizedScan {
  const raw = input.replace(/[\r\n\t]+$/g, '').replace(/^[\r\n\t ]+/, '')
  let data = raw
  let symbology = symbologyFromLabelType(hint.labelType)
  let gs1Flag = symbology === 'gs1-128'

  const aim = AIM_PREFIX_RE.exec(data)
  if (aim?.groups) {
    const fromAim = symbologyFromAim(aim.groups.code, aim.groups.mod)
    if (fromAim.symbology !== 'unknown') symbology = fromAim.symbology
    gs1Flag = gs1Flag || fromAim.gs1
    data = data.slice(aim[0].length)
  }

  if (data.startsWith(GS)) gs1Flag = true
  const looksGs1 = gs1Flag || /^\(\d{2,4}\)/.test(data)
  const gs1 = looksGs1 ? parseGs1(data) : null

  // eslint-disable-next-line no-control-regex
  const value = data.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  return { raw, value, symbology, gs1 }
}

export const SCAN_KINDS = ['order', 'manifest', 'lot', 'gtin', 'sscc', 'lookup', 'empty'] as const

export type ScanKind = (typeof SCAN_KINDS)[number]

export type ClassifiedScan = NormalizedScan & {
  kind: ScanKind
  /** Clé à envoyer à /v1/scan/resolve (token, code produit, SSCC ou lookup). */
  key: string | null
  parsed: ParsedScanRaw
  gtin: string | null
  batch: string | null
  expiry: string | null
  serial: string | null
}

/**
 * Classe une lecture normalisée. Les tokens After Lead priment ; ensuite GS1 / GTIN ;
 * le reste (emplacement, tracking, #réf, SKU) part en lookup côté serveur.
 */
export function classifyScan(scan: NormalizedScan): ClassifiedScan {
  const parsed = parseScanRaw(scan.gs1 ? '' : scan.value)
  const ai = scan.gs1 ?? {}
  const gtinFromAi = ai['01'] ? toGtin14(ai['01']) : null
  const plainGtin =
    !scan.gs1 && /^\d+$/.test(scan.value) && scan.symbology !== 'code128' ? toGtin14(scan.value) : null
  const gtin = gtinFromAi ?? plainGtin
  const base = {
    ...scan,
    parsed,
    gtin,
    batch: ai['10'] ?? null,
    expiry: ai['17'] ? gs1DateToIso(ai['17']) : null,
    serial: ai['21'] ?? null,
  }

  if (!scan.value) return { ...base, kind: 'empty', key: null }
  if (parsed.orderToken) return { ...base, kind: 'order', key: parsed.orderToken }
  if (parsed.manifestToken) return { ...base, kind: 'manifest', key: parsed.manifestToken }
  if (parsed.lotToken) return { ...base, kind: 'lot', key: parsed.lotToken }
  if (ai['00'] && /^\d{18}$/.test(ai['00'])) return { ...base, kind: 'sscc', key: ai['00'] }
  // Code-barres produit stocké tel qu'imprimé : clé = chiffres lus ; GTIN-14 seulement via AI (01).
  if (gtin) return { ...base, kind: 'gtin', key: gtinFromAi ?? scan.value }
  if (scan.gs1) return { ...base, kind: 'lookup', key: scan.value }
  return { ...base, kind: 'lookup', key: parsed.lookup }
}

/** Raccourci : normalise puis classe. */
export function readScan(input: string, hint: ScanHint = {}): ClassifiedScan {
  return classifyScan(normalizeScan(input, hint))
}
