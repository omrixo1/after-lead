import { ConfigService } from '@nestjs/config'

import { APP_CREDENTIALS_ENCRYPTION_KEY, CredentialsCryptoService } from './credentials-crypto'

describe('CredentialsCryptoService boot', () => {
  it('échoue sans APP_CREDENTIALS_ENCRYPTION_KEY (pas de fallback)', () => {
    const config = {
      get: (key: string) => (key === APP_CREDENTIALS_ENCRYPTION_KEY ? undefined : 'jwt-fallback'),
    } as unknown as ConfigService
    expect(() => new CredentialsCryptoService(config)).toThrow(/APP_CREDENTIALS_ENCRYPTION_KEY/)
  })

  it('démarre avec la clé requise', () => {
    const config = {
      get: (key: string) => (key === APP_CREDENTIALS_ENCRYPTION_KEY ? 'unit-test-key' : undefined),
    } as unknown as ConfigService
    const crypto = new CredentialsCryptoService(config)
    const enc = crypto.encryptJson({ a: 1 })
    expect(crypto.decryptJson(enc)).toEqual({ a: 1 })
  })
})
