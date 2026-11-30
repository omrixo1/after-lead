import { azertyToQwerty, labelQrUrl, parseScanCode, shortScanRaw } from '@afterlead/shared'

import { parseScanRaw } from './parse-scan-raw'

const TOKEN = 'KoKdZaC5BR0jzOl5W2WNkwiHYMDNB4XF'

/** What an AZERTY computer types when a QWERTY-configured scanner « presses » these keys (forward direction). */
const FORWARD: Record<string, string> = {
  '1': '&', '2': 'é', '3': '"', '4': "'", '5': '(', '6': '-', '7': 'è', '8': '_', '9': 'ç', '0': 'à',
  '-': ')', _: '°', '?': '§', '/': '!', '.': ':', ':': 'M', ',': ';', ';': 'm', m: ',', M: '?',
  a: 'q', q: 'a', z: 'w', w: 'z', A: 'Q', Q: 'A', Z: 'W', W: 'Z',
}
const typedOnAzerty = (s: string) => [...s].map((c) => FORWARD[c] ?? c).join('')

describe('parseScanCode', () => {
  it('reads our QR link on any host, with or without the label version', () => {
    for (const host of ['https://app.afterlead.io', 'http://localhost:3003', 'https://old-domain.example']) {
      expect(parseScanCode(`${host}/s/${TOKEN}`)).toMatchObject({ kind: 'link', token: TOKEN, tokenKind: 'order', version: null })
    }
    expect(parseScanCode(`https://app.afterlead.io/s/${TOKEN}?v=3`)).toMatchObject({ token: TOKEN, version: 3 })
    expect(parseScanCode(`/s/${TOKEN}?utm=x&v=12`)).toMatchObject({ token: TOKEN, version: 12 })
  })

  it('keeps manifest / lot QR apart from order labels', () => {
    expect(parseScanCode('https://app.afterlead.io/s/m_AbCdEfGhIjKlMnOpQrSt')).toMatchObject({ tokenKind: 'manifest' })
    expect(parseScanCode('/s/l_AbCdEfGhIjKlMnOpQrSt')).toMatchObject({ tokenKind: 'lot' })
  })

  it('reads the short barcode, the tracking number and a reference as text, never as a link', () => {
    expect(parseScanCode('AL1058B')).toMatchObject({ kind: 'text', lookup: 'AL1058B' })
    expect(parseScanCode('AL2026101610371A287F')).toMatchObject({ kind: 'text' })
    expect(parseScanCode('#1058')).toMatchObject({ kind: 'text', lookup: '1058' })
    expect(parseScanCode('')).toMatchObject({ kind: 'empty' })
  })

  it('a link that is not ours is a link without a token (never a lookup key)', () => {
    expect(parseScanCode('https://example.com/some/page')).toMatchObject({ kind: 'link', token: null })
    expect(parseScanCode('http://localhost:3003/s/short')).toMatchObject({ kind: 'link', token: null })
  })

  it('ignores scanner prefix / suffix characters around a link', () => {
    expect(parseScanCode(`]Q1https://app.afterlead.io/s/${TOKEN}\r`)).toMatchObject({ token: TOKEN })
  })

  it('recovers a link typed by a QWERTY scanner on an AZERTY computer', () => {
    const typed = typedOnAzerty(`https://app.afterlead.io/s/${TOKEN}?v=2`)
    expect(typed).not.toContain('/s/')
    expect(parseScanCode(typed)).toMatchObject({ kind: 'link', token: TOKEN, version: 2 })
    expect(azertyToQwerty(typed)).toBe(`https://app.afterlead.io/s/${TOKEN}?v=2`)
  })

  it('does not touch a plain code that happens to contain AZERTY-looking characters', () => {
    expect(parseScanCode('WC-1055')).toMatchObject({ kind: 'text', lookup: 'WC-1055' })
  })
})

describe('parseScanRaw (backend view of the same reader)', () => {
  it('exposes tokens, version and link flag', () => {
    const p = parseScanRaw(`https://app.afterlead.io/s/${TOKEN}?v=2`)
    expect(p).toMatchObject({ orderToken: TOKEN, version: 2, isLink: true, lookup: null })
    expect(parseScanRaw('AL1058B')).toMatchObject({ lookup: 'AL1058B', isLink: false, version: null })
  })
})

describe('shortScanRaw / labelQrUrl', () => {
  it('never shows a full URL, and is capped', () => {
    expect(shortScanRaw(`https://app.afterlead.io/s/${TOKEN}`)).toBe('…/s/KoKdZaC5…')
    expect(shortScanRaw('https://example.com/a/very/long/path/that/keeps/going/and/going')).toHaveLength(36)
    expect(shortScanRaw('AL1058B')).toBe('AL1058B')
  })

  it('writes the label version in the QR link, replacing any previous one', () => {
    expect(labelQrUrl('https://app.afterlead.io/s/abc', 2)).toBe('https://app.afterlead.io/s/abc?v=2')
    expect(labelQrUrl('https://app.afterlead.io/s/abc?v=1', 3)).toBe('https://app.afterlead.io/s/abc?v=3')
  })
})
