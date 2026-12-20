import { serializeConnection } from './connection-serializer'

describe('serializeConnection', () => {
  it('n’inclut jamais credentialsEnc ni secrets settings', () => {
    const out = serializeConnection({
      id: 'c1',
      tenantId: 't1',
      provider: 'shopify',
      name: 'Shop',
      externalAccountId: 'x.myshopify.com',
      status: 'CONNECTED',
      lastSyncAt: null,
      lastError: null,
      authFailureCount: 0,
      settings: {
        mode: 'oauth',
        clientSecret: 'secret',
        oauthState: 'nonce',
        accessToken: 'tok',
        refreshToken: 'shprt_secret',
      },
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-02'),
      credentialsEnc: 'enc:gcm1:iv:tag:data',
    })
    expect(out).not.toHaveProperty('credentialsEnc')
    expect(JSON.stringify(out)).not.toContain('enc:gcm1')
    expect(JSON.stringify(out)).not.toContain('secret')
    expect(JSON.stringify(out)).not.toContain('tok')
    expect(out.settings).toEqual({ mode: 'oauth' })
  })
})
