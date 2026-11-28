/**
 * The code printed (as Code128) on a shipping label: short, letters and digits only, easy to scan and to read aloud.
 *
 *   AL + order number + label version letter      #1055, first label  → AL1055A
 *                                                 #1055, carrier changed → AL1055B
 *
 * The long tracking number stays on the label as text. An order whose number is not plain letters/digits (or that
 * shares its number with another order of the workspace) uses `ALX` + the last 7 characters of its id instead.
 */
export const LABEL_CODE_PREFIX = 'AL'
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

/** 1 → A, 2 → B … 26 → Z, 27 → A (a label is hardly ever reprinted 26 times). */
export function labelVersionLetter(version: number): string {
  const v = Math.max(1, Math.floor(version || 1))
  return ALPHABET[(v - 1) % 26]!
}

/** « #1055 » → « 1055 », « #LV1 » → « LV1 »; null when the number holds anything else (spaces, dashes…). */
export function labelOrderBase(externalNumber: string | null | undefined): string | null {
  const m = /^#?([A-Za-z0-9]{1,12})$/.exec((externalNumber ?? '').trim())
  return m ? m[1]!.toUpperCase() : null
}

export function shortLabelCode(args: {
  externalNumber: string | null | undefined
  id: string
  version: number
  /** Another order of the workspace has the same number. */
  clash?: boolean
}): string {
  const base = args.clash ? null : labelOrderBase(args.externalNumber)
  const body = base ?? `X${args.id.slice(-7).toUpperCase()}`
  return `${LABEL_CODE_PREFIX}${body}${labelVersionLetter(args.version)}`
}

export type ParsedLabelCode =
  | { kind: 'number'; base: string; version: number }
  | { kind: 'id'; tail: string; version: number }

/** Long tracking numbers (`AL20261128…`) are never short codes. */
const SHORT_MAX_LEN = 16

/** `AL1055B` → { kind: 'number', base: '1055', version: 2 }; anything else (tracking numbers, typed refs) → null. */
export function parseShortLabelCode(raw: string): ParsedLabelCode | null {
  const code = raw.trim().toUpperCase()
  if (code.length > SHORT_MAX_LEN) return null
  const m = /^AL([0-9A-Z]{1,12})([A-Z])$/.exec(code)
  if (!m) return null
  const version = ALPHABET.indexOf(m[2]!) + 1
  const body = m[1]!
  if (/^X[0-9A-Z]{7}$/.test(body)) return { kind: 'id', tail: body.slice(1).toLowerCase(), version }
  return { kind: 'number', base: body, version }
}
