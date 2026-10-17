import { describe, expect, it } from 'vitest'

import { parseScanRaw, scanRowRefLabel, userFacingScanError } from './parse-scan-raw'

describe('parseScanRaw', () => {
  it('extrait le token depuis une URL localhost', () => {
    const p = parseScanRaw('http://localhost:3003/s/KoKdZaC5BR0jzOl5W2WNkwiHYMDNB4XF')
    expect(p.orderToken).toBe('KoKdZaC5BR0jzOl5W2WNkwiHYMDNB4XF')
    expect(p.lookup).toBeNull()
  })

  it('accepte https://any-host/s/{token}', () => {
    const p = parseScanRaw('https://app.afterlead.io/s/AbCdEfGhIjKlMnOpQrStUvWx')
    expect(p.orderToken).toBe('AbCdEfGhIjKlMnOpQrStUvWx')
  })

  it('accepte /s/{token} et le tracking', () => {
    expect(parseScanRaw('/s/AbCdEfGhIjKlMnOpQrStUvWx').orderToken).toBe('AbCdEfGhIjKlMnOpQrStUvWx')
    expect(parseScanRaw('AL2026101610371A287F').lookup).toBe('AL2026101610371A287F')
    expect(parseScanRaw('#1037').lookup).toBe('1037')
  })

  it('ne met jamais une URL en lookup', () => {
    expect(parseScanRaw('http://localhost:3003/s/short').lookup).toBeNull()
  })
})

describe('scanRowRefLabel', () => {
  it('affiche #1037, jamais l’URL', () => {
    expect(
      scanRowRefLabel({
        externalNumber: '#1037',
        raw: 'http://localhost:3003/s/KoKdZaC5BR0jzOl5W2WNkwiHYMDNB4XF',
      }),
    ).toBe('#1037')
    expect(
      scanRowRefLabel({ raw: 'http://localhost:3003/s/KoKdZaC5BR0jzOl5W2WNkwiHYMDNB4XF' }),
    ).toBe('—')
    expect(scanRowRefLabel({ raw: '#1037' })).toBe('#1037')
  })
})

describe('userFacingScanError', () => {
  it('masque les hints npm', () => {
    expect(
      userFacingScanError(
        new Error("Délai. Démarrez le backend : `cd backend && npm run start:dev`"),
      ),
    ).toBe('Le serveur ne répond pas — réessayez')
  })
})
