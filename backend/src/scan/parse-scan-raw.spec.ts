import { parseScanRaw } from './parse-scan-raw'

describe('parseScanRaw', () => {
  it('détecte un token lot l_', () => {
    expect(parseScanRaw('/s/l_AbCdEfGhIjKlMnOpQrSt').lotToken).toBe('l_AbCdEfGhIjKlMnOpQrSt')
    expect(parseScanRaw('l_AbCdEfGhIjKlMnOpQrStUv').lotToken).toBe('l_AbCdEfGhIjKlMnOpQrStUv')
    expect(parseScanRaw('l_AbCdEfGhIjKlMnOpQrStUv').orderToken).toBeNull()
  })

  it('extrait le token depuis http://localhost/…/s/{token}', () => {
    const p = parseScanRaw('http://localhost:3003/s/KoKdZaC5BR0jzOl5W2WNkwiHYMDNB4XF')
    expect(p.orderToken).toBe('KoKdZaC5BR0jzOl5W2WNkwiHYMDNB4XF')
    expect(p.lookup).toBeNull()
  })

  it('accepte https://any-host/s/{token} et /s/{token}', () => {
    expect(parseScanRaw('https://app.afterlead.io/s/AbCdEfGhIjKlMnOpQrStUvWx').orderToken).toBe(
      'AbCdEfGhIjKlMnOpQrStUvWx',
    )
    expect(parseScanRaw('/s/AbCdEfGhIjKlMnOpQrStUvWx').orderToken).toBe('AbCdEfGhIjKlMnOpQrStUvWx')
  })

  it('distingue tracking Code128 / réf commande d’un token QR', () => {
    expect(parseScanRaw('AL2026101610371A287F').lookup).toBe('AL2026101610371A287F')
    expect(parseScanRaw('AL2026101610371A287F').orderToken).toBeNull()
    expect(parseScanRaw('#1037').lookup).toBe('1037')
    expect(parseScanRaw('abcdefghijklmnopqrstuvwxyz12').orderToken).toBe(
      'abcdefghijklmnopqrstuvwxyz12',
    )
  })

  it('ne met jamais une URL en lookup DB', () => {
    expect(parseScanRaw('http://localhost:3003/s/short').lookup).toBeNull()
    expect(parseScanRaw('https://x.test/other').lookup).toBeNull()
  })
})
