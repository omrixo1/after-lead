import { testServerRefusal } from './dev-api-port'

const LOCAL = 'postgresql://me@127.0.0.1:5432/afterlead'

describe('testServerRefusal', () => {
  it('ignores normal (non test-server) boots', () => {
    expect(testServerRefusal({ PORT: '5001', DATABASE_URL: 'postgresql://u@aws-0.pooler.supabase.com:6543/postgres' })).toBeNull()
  })

  it('accepts a local DB on the test port', () => {
    expect(
      testServerRefusal({ AFTERLEAD_TEST_SERVER: '1', PORT: '5099', DATABASE_URL: LOCAL, DIRECT_URL: LOCAL }),
    ).toBeNull()
  })

  it('refuses the dev API port', () => {
    expect(testServerRefusal({ AFTERLEAD_TEST_SERVER: '1', PORT: '5001', DATABASE_URL: LOCAL })).toMatch(/dev API port/)
  })

  it('refuses a missing PORT', () => {
    expect(testServerRefusal({ AFTERLEAD_TEST_SERVER: '1', DATABASE_URL: LOCAL })).toMatch(/PORT must be set/)
  })

  it('refuses Supabase in DATABASE_URL or DIRECT_URL', () => {
    const supabase = 'postgresql://u@aws-0-eu-central-1.pooler.supabase.com:6543/postgres'
    expect(testServerRefusal({ AFTERLEAD_TEST_SERVER: '1', PORT: '5099', DATABASE_URL: supabase })).toMatch(
      /DATABASE_URL must be a local Postgres/,
    )
    expect(
      testServerRefusal({ AFTERLEAD_TEST_SERVER: '1', PORT: '5099', DATABASE_URL: LOCAL, DIRECT_URL: supabase }),
    ).toMatch(/DIRECT_URL must be a local Postgres/)
  })
})
