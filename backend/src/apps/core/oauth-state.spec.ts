import { buildOAuthState, OAUTH_STATE_TTL_MS, OAuthStateError, signOAuthState, verifyOAuthState } from './oauth-state'

const SECRET = 'test-oauth-secret-key'

describe('oauth-state', () => {
  const base = {
    tenantId: 'tenant_1',
    connectionId: 'conn_1',
    nonce: 'abc123',
    exp: Date.now() + OAUTH_STATE_TTL_MS,
  }

  it('round-trips a valid signed state', () => {
    const state = signOAuthState(base, SECRET)
    expect(verifyOAuthState(state, SECRET)).toEqual(base)
  })

  it('rejects tampered state', () => {
    const state = signOAuthState(base, SECRET)
    const [body] = state.split('.')
    const tampered = `${body}.deadbeef`
    expect(() => verifyOAuthState(tampered, SECRET)).toThrow(OAuthStateError)
    expect(() => verifyOAuthState(tampered, SECRET)).toThrow(/altéré/)
  })

  it('rejects expired state', () => {
    const state = signOAuthState({ ...base, exp: Date.now() - 1000 }, SECRET)
    expect(() => verifyOAuthState(state, SECRET)).toThrow(/expiré/)
  })

  it('buildOAuthState sets 15 min TTL', () => {
    const now = 1_700_000_000_000
    const state = buildOAuthState({
      tenantId: 't',
      connectionId: 'c',
      nonce: 'n',
      secret: SECRET,
      now,
    })
    const payload = verifyOAuthState(state, SECRET, now + 1000)
    expect(payload.exp).toBe(now + OAUTH_STATE_TTL_MS)
  })
})
