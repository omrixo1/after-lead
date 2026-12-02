import { intigoWebhookSignature, verifyIntigoWebhookSignature } from './intigo-webhook-signature'

describe('intigo webhook signature', () => {
  const secret = 'test-webhook-secret-32chars-min!!'
  const body = Buffer.from(
    JSON.stringify({
      event_type: 'parcel.status_changed',
      timestamp: '2026-04-02T12:00:00.000Z',
      data: { nid: 'NID123', old_status: 1000, new_status: 2000, status_label: 'En attente' },
    }),
  )

  it('accepts sha256= hex HMAC', () => {
    const sig = intigoWebhookSignature(secret, body)
    expect(sig.startsWith('sha256=')).toBe(true)
    expect(verifyIntigoWebhookSignature(secret, body, sig)).toBe(true)
  })

  it('accepts bare hex for resilience', () => {
    const sig = intigoWebhookSignature(secret, body)
    expect(verifyIntigoWebhookSignature(secret, body, sig.slice('sha256='.length))).toBe(true)
  })

  it('rejects wrong secret / tampered body / missing header', () => {
    const sig = intigoWebhookSignature(secret, body)
    expect(verifyIntigoWebhookSignature('other-secret', body, sig)).toBe(false)
    expect(verifyIntigoWebhookSignature(secret, Buffer.from('{}'), sig)).toBe(false)
    expect(verifyIntigoWebhookSignature(secret, body, undefined)).toBe(false)
    expect(verifyIntigoWebhookSignature(secret, body, 'sha256=deadbeef')).toBe(false)
  })
})
