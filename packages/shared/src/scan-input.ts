/**
 * What a USB barcode scanner « typed », cleaned up so the code can be looked up.
 *
 * A scanner is a keyboard. On an AZERTY layout its digits come out as the unshifted symbols of the top row
 * (& é " ' ( - è _ ç à = 1 2 3 4 5 6 7 8 9 0). Some scanners also add a prefix / suffix (control characters, an AIM
 * symbology id such as `]C0`). None of that must change which parcel is meant.
 */
const AZERTY_DIGITS: Record<string, string> = {
  '&': '1',
  'é': '2',
  '"': '3',
  "'": '4',
  '(': '5',
  '-': '6',
  'è': '7',
  '_': '8',
  'ç': '9',
  'à': '0',
}

/** Characters that only an AZERTY scanner produces for a digit (never part of a printed code). */
const AZERTY_ONLY = /[&é"'(èçà_]/

export type ScanInputInfo = {
  /** Raw text as typed. */
  raw: string
  /** Cleaned text (no prefix / suffix, AZERTY digits mapped back), same case as typed. */
  code: string
  /** True when AZERTY symbols were turned back into digits. */
  azertyFixed: boolean
  /** An AIM symbology identifier, a prefix or control characters were removed. */
  stripped: boolean
}

export function inspectScanInput(raw: string): ScanInputInfo {
  const original = raw ?? ''
  let text = original
  // Control characters (STX/ETX/CR/LF/TAB…) and the invisible bidi / zero-width ones some scanners emit.
  // eslint-disable-next-line no-control-regex
  text = text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '')
  // AIM symbology identifier: `]C0` (Code128), `]Q1` (QR), `]E0`…
  text = text.replace(/^\][A-Za-z][0-9A-Za-z]/, '')
  text = text.trim()
  const stripped = text !== original.trim()
  let azertyFixed = false
  // Only when there is no real digit at all: a code typed by hand (« #1055 », « WC-1055 ») is left alone.
  if (!/[0-9]/.test(text) && AZERTY_ONLY.test(text)) {
    text = text.replace(/[&é"'(\-è_çà]/g, (c) => AZERTY_DIGITS[c] ?? c)
    azertyFixed = true
  }
  return { raw: original, code: text, azertyFixed, stripped }
}

/** The cleaned code of a scan (see {@link inspectScanInput}). */
export function normalizeScanInput(raw: string): string {
  return inspectScanInput(raw).code
}

const AZERTY_LETTER_SWAP: Record<string, string> = { A: 'Q', Q: 'A', Z: 'W', W: 'Z', a: 'q', q: 'a', z: 'w', w: 'z' }

/**
 * A scanner set up for a QWERTY keyboard, read by an AZERTY computer, swaps A↔Q and Z↔W. Used as a second try when
 * the code as typed matches nothing.
 */
export function swapAzertyLetters(code: string): string {
  return code.replace(/[AQZWaqzw]/g, (c) => AZERTY_LETTER_SWAP[c] ?? c)
}
