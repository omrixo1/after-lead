import {
  parseGoogleOAuthIntent,
  signGoogleOAuthState,
  verifyGoogleOAuthState,
} from './google-oauth-state'

describe('google-oauth-state', () => {
  const secret = 'test-oauth-state-secret'

  it('signs and verifies login/signup intent', () => {
    const login = signGoogleOAuthState('login', secret, 1_700_000_000)
    const signup = signGoogleOAuthState('signup', secret, 1_700_000_000)
    expect(verifyGoogleOAuthState(login, secret, 1_700_000_010)?.intent).toBe('login')
    expect(verifyGoogleOAuthState(signup, secret, 1_700_000_010)?.intent).toBe('signup')
  })

  it('rejects tampered or expired state', () => {
    const state = signGoogleOAuthState('signup', secret, 1_700_000_000)
    expect(verifyGoogleOAuthState(state + 'x', secret, 1_700_000_010)).toBeNull()
    expect(verifyGoogleOAuthState(state, 'other-secret', 1_700_000_010)).toBeNull()
    expect(verifyGoogleOAuthState(state, secret, 1_700_000_000 + 16 * 60)).toBeNull()
  })

  it('parses intent query safely', () => {
    expect(parseGoogleOAuthIntent('signup')).toBe('signup')
    expect(parseGoogleOAuthIntent(['signup'])).toBe('signup')
    expect(parseGoogleOAuthIntent('login')).toBe('login')
    expect(parseGoogleOAuthIntent(undefined)).toBe('login')
    expect(parseGoogleOAuthIntent('other')).toBe('login')
  })
})
