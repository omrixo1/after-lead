/**
 * What a scan (USB scanner or camera) holds, read once for every scan screen.
 *
 * A label carries two codes: the Code128 barcode (`AL1058B`: order number + label version) and a QR code with the
 * public tracking link (`https://app.afterlead.io/s/<token>?v=2`). A screen can receive either one, the carrier
 * tracking number, an order reference (`#1058`) or a manifest / lot QR.
 */
export type ScanCode =
  | { kind: 'empty'; raw: string }
  /** A link or token: `token` is null for a link that is not one of ours (any other URL). */
  | {
      kind: 'link'
      raw: string
      token: string | null
      tokenKind: 'order' | 'manifest' | 'lot' | null
      /** Label version printed in the QR (`?v=2`); null on a QR printed before versions were added. */
      version: number | null
    }
  /** A code typed or read as text (barcode, tracking number, reference). `lookup` has no leading `#`. */
  | { kind: 'text'; raw: string; lookup: string }

const TOKEN_IN_LINK = /\/s\/((?:m_|l_)[A-Za-z0-9_-]{12,}|[A-Za-z0-9_-]{16,})/i
const VERSION_IN_LINK = /[?&]v=(\d{1,3})(?![0-9])/i

/**
 * A scanner set up as QWERTY but read by an AZERTY computer types every character of the QR link on the wrong key
 * (`:` → `M`, `/` → `!`, `.` → `:`, digits → `&é"'(-è_çà`, A↔Q, Z↔W, `m` → `,`, `M` → `?`). Inverse of that mapping, used only to
 * recover a link that would otherwise be unreadable.
 */
const AZERTY_TO_QWERTY: Record<string, string> = {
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
  ')': '-',
  '°': '_',
  '§': '?',
  '?': 'M',
  '!': '/',
  ':': '.',
  ';': ',',
  ',': 'm',
  m: ';',
  M: ':',
  a: 'q',
  q: 'a',
  z: 'w',
  w: 'z',
  A: 'Q',
  Q: 'A',
  Z: 'W',
  W: 'Z',
}

export function azertyToQwerty(text: string): string {
  let out = ''
  for (const ch of text) out += AZERTY_TO_QWERTY[ch] ?? ch
  return out
}

/** Control characters, invisible bidi marks and an AIM symbology id (`]Q1`) removed: the text as the code reads. */
function stripScanText(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return (raw ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '').replace(/^\][A-Za-z][0-9A-Za-z]/, '').trim()
}

function tokenKindOf(token: string): 'order' | 'manifest' | 'lot' {
  if (token.startsWith('m_')) return 'manifest'
  if (token.startsWith('l_')) return 'lot'
  return 'order'
}

function readLink(text: string): Extract<ScanCode, { kind: 'link' }> | null {
  const m = TOKEN_IN_LINK.exec(text)
  if (m?.[1]) {
    const token = m[1]
    const v = VERSION_IN_LINK.exec(text.slice((m.index ?? 0) + m[0].length))
    return {
      kind: 'link',
      raw: text,
      token,
      tokenKind: tokenKindOf(token),
      version: v?.[1] ? Math.max(1, Number(v[1])) : null,
    }
  }
  return null
}

export function parseScanCode(input: string): ScanCode {
  const text = stripScanText(input)
  if (!text) return { kind: 'empty', raw: '' }

  // 1. Our link, as typed (camera, or a scanner on the right layout).
  const link = readLink(text)
  if (link) return link

  // 2. The same link typed by a scanner on the wrong keyboard layout.
  if (!text.includes('/s/') && text.length >= 20) {
    const fixed = azertyToQwerty(text)
    if (fixed.includes('/s/')) {
      const recovered = readLink(fixed)
      if (recovered) return { ...recovered, raw: text }
    }
  }

  // 3. A bare token (manifest / lot QR sent without the host, or an order token).
  if (/^m_[A-Za-z0-9_-]{14,}$/.test(text)) return { kind: 'link', raw: text, token: text, tokenKind: 'manifest', version: null }
  if (/^l_[A-Za-z0-9_-]{14,}$/.test(text)) return { kind: 'link', raw: text, token: text, tokenKind: 'lot', version: null }
  // Order token = base64url ~32 chars (randomBytes(24)); a tracking number (~20) stays a text code.
  if (/^[A-Za-z0-9_-]{28,}$/.test(text)) return { kind: 'link', raw: text, token: text, tokenKind: 'order', version: null }

  // 4. Some other link (not ours): never used as a lookup key.
  if (/^https?:\/\//i.test(text) || text.includes('/s/')) {
    return { kind: 'link', raw: text, token: null, tokenKind: null, version: null }
  }

  const lookup = text.replace(/^#+/, '').trim()
  return lookup ? { kind: 'text', raw: text, lookup } : { kind: 'empty', raw: '' }
}

/** True for a scan that is a link / QR (not a barcode or a typed code). */
export function isScanLink(input: string): boolean {
  return parseScanCode(input).kind === 'link'
}

/**
 * The scanned value as a short, harmless string for a small grey line under an error: never the full URL, capped.
 * `https://app.afterlead.io/s/AbCdEf…` → `…/s/AbCdEfGh…`.
 */
export function shortScanRaw(raw: string, max = 36): string {
  const text = stripScanText(raw)
  const link = TOKEN_IN_LINK.exec(text)
  const shown = link ? `…/s/${link[1]!.slice(0, 8)}…` : text.replace(/^https?:\/\//i, '')
  return shown.length > max ? `${shown.slice(0, max - 1)}…` : shown
}

/** Label version printed in the QR of a label: appended to the public link (`…/s/<token>?v=2`). */
export function labelQrUrl(url: string, version: number): string {
  const v = Math.max(1, Math.trunc(version) || 1)
  return `${url.replace(/[?#].*$/, '')}?v=${v}`
}
