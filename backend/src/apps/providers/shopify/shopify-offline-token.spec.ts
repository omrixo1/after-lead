import {
  accessTokenNeedsRefresh,
  applyShopifyTokenResponse,
  isLegacyNonExpiringToken,
  refreshTokenIsExpired,
  shopifyOfflineTokenKind,
} from './shopify-offline-token'

describe('shopify offline token helpers', () => {
  it('treats accessToken without refresh/expiry as legacy', () => {
    expect(isLegacyNonExpiringToken({ accessToken: 'shpat_old' })).toBe(true)
    expect(shopifyOfflineTokenKind({ accessToken: 'shpat_old' })).toBe('legacy')
  })

  it('stores absolute expiries from expires_in', () => {
    const now = Date.parse('2026-12-20T00:00:00.000Z')
    const next = applyShopifyTokenResponse(
      { shop: 'demo.myshopify.com', clientId: 'cid', clientSecret: 'sec' },
      {
        access_token: 'shpat_new',
        refresh_token: 'shprt_new',
        expires_in: 3600,
        refresh_token_expires_in: 7776000,
      },
      now,
    )
    expect(next.accessToken).toBe('shpat_new')
    expect(next.refreshToken).toBe('shprt_new')
    expect(next.accessTokenExpiresAt).toBe('2026-12-20T01:00:00.000Z')
    expect(next.refreshTokenExpiresAt).toBe('2027-03-20T00:00:00.000Z')
    expect(shopifyOfflineTokenKind(next)).toBe('expiring')
  })

  it('refreshes when the access token expires in under 5 minutes', () => {
    const now = Date.parse('2026-12-20T00:00:00.000Z')
    expect(
      accessTokenNeedsRefresh(
        {
          accessToken: 'shpat_x',
          refreshToken: 'shprt_x',
          accessTokenExpiresAt: '2026-12-20T00:04:00.000Z',
        },
        now,
      ),
    ).toBe(true)
    expect(
      accessTokenNeedsRefresh(
        {
          accessToken: 'shpat_x',
          refreshToken: 'shprt_x',
          accessTokenExpiresAt: '2026-12-20T00:10:00.000Z',
        },
        now,
      ),
    ).toBe(false)
  })

  it('detects an expired refresh token', () => {
    expect(
      refreshTokenIsExpired(
        { refreshToken: 'shprt_x', refreshTokenExpiresAt: '2026-12-19T00:00:00.000Z' },
        Date.parse('2026-12-20T00:00:00.000Z'),
      ),
    ).toBe(true)
  })
})
