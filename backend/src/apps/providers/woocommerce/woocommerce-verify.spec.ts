import { createHmac } from 'crypto'

import type { AppConnection } from '@prisma/client'

import { CredentialsCryptoService } from '../../core/credentials-crypto'
import { verifyWooSignature } from './woocommerce-verify'

describe('verifyWooSignature', () => {
  const secret = 'woo-webhook-secret'
  const crypto = {
    decryptJson: () => ({ webhookSecret: secret }),
  } as unknown as CredentialsCryptoService
  const connection = { credentialsEnc: 'x' } as AppConnection
  const body = Buffer.from('{"id":99}', 'utf8')
  const good = createHmac('sha256', secret).update(body).digest('base64')

  it('accepts valid signature', () => {
    expect(
      verifyWooSignature(body, { 'x-wc-webhook-signature': good }, connection, crypto),
    ).toBe(true)
  })

  it('rejects invalid signature', () => {
    expect(
      verifyWooSignature(body, { 'x-wc-webhook-signature': 'nope' }, connection, crypto),
    ).toBe(false)
  })
})
