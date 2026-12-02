import { ConfigService } from '@nestjs/config'

import { matchStoredReason } from '@afterlead/shared'

import { apiReasonFromError } from '../../common/api-text'
import {
  APP_CREDENTIALS_ENCRYPTION_KEY,
  CredentialsCryptoService,
  CredentialsUndecryptableError,
} from './credentials-crypto'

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
    expect(crypto.keyFingerprint()).toMatch(/^[a-f0-9]{16}$/)
  })

  it('fingerprint change quand la clé change', () => {
    const withKey = (k: string) =>
      new CredentialsCryptoService({
        get: (key: string) => (key === APP_CREDENTIALS_ENCRYPTION_KEY ? k : undefined),
      } as unknown as ConfigService)
    expect(withKey('key-a').keyFingerprint()).not.toBe(withKey('key-b').keyFingerprint())
  })

  it('autre clé → CredentialsUndecryptableError avec code « reconnecter » (pas l’erreur Node brute)', () => {
    const withKey = (k: string) =>
      new CredentialsCryptoService({
        get: (key: string) => (key === APP_CREDENTIALS_ENCRYPTION_KEY ? k : undefined),
      } as unknown as ConfigService)
    const enc = withKey('key-a').encryptUtf8('secret')
    let caught: unknown
    try {
      withKey('key-b').decryptUtf8(enc)
    } catch (err) {
      caught = err
    }
    expect(caught).toBeInstanceOf(CredentialsUndecryptableError)
    expect(apiReasonFromError(caught).reasonCode).toBe('apps.credentialsReconnect')
    expect(matchStoredReason((caught as Error).message)?.code).toBe('credentialsReconnect')
    expect(matchStoredReason('Unsupported state or unable to authenticate data')?.code).toBe(
      'credentialsReconnect',
    )
  })
})
