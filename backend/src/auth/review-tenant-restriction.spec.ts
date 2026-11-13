import { isReviewTenantAllowed, reviewTenantAllowlist } from './review-tenant-restriction'

describe('review tenant restriction', () => {
  it('is off unless REVIEW_TENANT_ALLOWLIST is set', () => {
    expect(reviewTenantAllowlist({})).toBeNull()
    expect(reviewTenantAllowlist({ REVIEW_TENANT_ALLOWLIST: ' , ' })).toBeNull()
    expect(isReviewTenantAllowed('vea', null)).toBe(true)
  })

  it('is never active in production', () => {
    expect(reviewTenantAllowlist({ NODE_ENV: 'production', REVIEW_TENANT_ALLOWLIST: 'wms-demo' })).toBeNull()
  })

  it('allows only the listed slugs (trimmed, case-insensitive)', () => {
    const list = reviewTenantAllowlist({ NODE_ENV: 'development', REVIEW_TENANT_ALLOWLIST: 'wms-demo, Demo' })
    expect(isReviewTenantAllowed('wms-demo', list)).toBe(true)
    expect(isReviewTenantAllowed('DEMO', list)).toBe(true)
    expect(isReviewTenantAllowed('vea', list)).toBe(false)
    expect(isReviewTenantAllowed(null, list)).toBe(false)
  })
})
