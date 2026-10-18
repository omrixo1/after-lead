import {
  buildStableInstallUrl,
  hashInstallToken,
  INSTALL_LINK_TTL_MS,
  installLinkExpiresAt,
  installTokenMatches,
  issueInstallTokenPlain,
} from './install-link-token'

describe('install-link-token', () => {
  it('hash est déterministe et match timing-safe', () => {
    const plain = issueInstallTokenPlain()
    const hash = hashInstallToken(plain)
    expect(hash).toHaveLength(64)
    expect(installTokenMatches(plain, hash)).toBe(true)
    expect(installTokenMatches(plain + 'x', hash)).toBe(false)
  })

  it('TTL 14 jours', () => {
    const now = Date.parse('2026-10-13T12:00:00.000Z')
    const exp = installLinkExpiresAt(now)
    expect(exp.getTime() - now).toBe(INSTALL_LINK_TTL_MS)
  })

  it('URL stable pointe vers /apps/shopify/start/', () => {
    expect(buildStableInstallUrl('https://api.example.com/', 'tok_abc')).toBe(
      'https://api.example.com/apps/shopify/start/tok_abc',
    )
  })
})
