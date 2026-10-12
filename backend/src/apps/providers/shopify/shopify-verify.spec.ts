import { createHmac } from 'crypto'

import type { AppConnection } from '@prisma/client'

import { CredentialsCryptoService } from '../../core/credentials-crypto'
import { verifyShopifyHmac } from './shopify-verify'

describe('verifyShopifyHmac', () => {
  const secret = 'shhh-test-secret'
  const crypto = {
    decryptJson: () => ({ webhookSecret: secret }),
  } as unknown as CredentialsCryptoService

  const connection = { credentialsEnc: 'x' } as AppConnection
  const body = Buffer.from('{"id":1}', 'utf8')
  const good = createHmac('sha256', secret).update(body).digest('base64')

  it('accepts valid signature', () => {
    expect(
      verifyShopifyHmac(body, { 'x-shopify-hmac-sha256': good }, connection, crypto),
    ).toBe(true)
  })

  it('rejects invalid signature', () => {
    expect(
      verifyShopifyHmac(body, { 'x-shopify-hmac-sha256': 'aaaa' }, connection, crypto),
    ).toBe(false)
  })
})
