import { testServerRefusal } from './dev-api-port'

const SUPABASE = 'postgresql://u@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true'
const base = {
  AFTERLEAD_TEST_SERVER: '1',
  DATABASE_URL: SUPABASE,
  DISABLE_BACKGROUND_JOBS: 'true',
  REVIEW_TENANT_ALLOWLIST: 'wms-demo,demo',
}

describe('testServerRefusal', () => {
  it('ignores normal (non test-server) boots', () => {
    expect(testServerRefusal({ PORT: '5001', DATABASE_URL: SUPABASE })).toBeNull()
  })

  it('accepts the dev database on the test port with background jobs off', () => {
    expect(testServerRefusal({ ...base, PORT: '5099' })).toBeNull()
  })

  it('refuses the dev API port', () => {
    expect(testServerRefusal({ ...base, PORT: '5001' })).toMatch(/dev API port/)
  })

  it('refuses a missing PORT', () => {
    expect(testServerRefusal({ ...base })).toMatch(/PORT must be set/)
  })

  it('refuses a missing or invalid DATABASE_URL', () => {
    expect(testServerRefusal({ ...base, PORT: '5099', DATABASE_URL: '' })).toMatch(/DATABASE_URL is missing/)
    expect(testServerRefusal({ ...base, PORT: '5099', DATABASE_URL: 'nope' })).toMatch(/not a valid URL/)
  })

  it('refuses background jobs on the review server', () => {
    expect(testServerRefusal({ ...base, PORT: '5099', DISABLE_BACKGROUND_JOBS: 'false' })).toMatch(
      /DISABLE_BACKGROUND_JOBS/,
    )
  })

  it('refuses a review server without the demo-tenant allowlist', () => {
    expect(testServerRefusal({ ...base, PORT: '5099', REVIEW_TENANT_ALLOWLIST: '' })).toMatch(/REVIEW_TENANT_ALLOWLIST/)
  })
})
