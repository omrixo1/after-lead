import {
  assertDevDatabaseAllowed,
  assertTestDatabaseUrl,
  describeDatabaseMode,
  extractSupabaseProjectRef,
  isLocalDbHost,
  isRemoteTestDatabase,
  shouldWarnProdRuntimeOnSessionPort,
} from './db-url'

describe('db-url guards', () => {
  const keys = ['NODE_ENV', 'ALLOW_REMOTE_DB'] as const
  const prev: Record<string, string | undefined> = {}

  beforeEach(() => {
    for (const k of keys) prev[k] = process.env[k]
  })

  afterEach(() => {
    for (const k of keys) {
      if (prev[k] === undefined) delete process.env[k]
      else process.env[k] = prev[k]
    }
  })

  it('détecte local vs supabase', () => {
    expect(describeDatabaseMode('postgresql://u:p@127.0.0.1:5432/afterlead').mode).toBe('local')
    expect(
      describeDatabaseMode(
        'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:5432/postgres',
      ).mode,
    ).toBe('supabase_session')
    expect(
      describeDatabaseMode(
        'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
      ).mode,
    ).toBe('supabase_transaction')
  })

  it('assertDevDatabaseAllowed refuse le remote en development', () => {
    process.env.NODE_ENV = 'development'
    delete process.env.ALLOW_REMOTE_DB
    expect(() =>
      assertDevDatabaseAllowed(
        'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:5432/postgres',
      ),
    ).toThrow(/localhost/)
    expect(() =>
      assertDevDatabaseAllowed('postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead'),
    ).not.toThrow()
  })

  it('ALLOW_REMOTE_DB=1 autorise le remote en development', () => {
    process.env.NODE_ENV = 'development'
    process.env.ALLOW_REMOTE_DB = '1'
    expect(() =>
      assertDevDatabaseAllowed(
        'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:5432/postgres',
      ),
    ).not.toThrow()
  })

  it('assertTestDatabaseUrl only accepts the test schema, never public', () => {
    const pooler = 'aws-0-eu-west-1.pooler.supabase.com'
    expect(() =>
      assertTestDatabaseUrl('postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test'),
    ).toThrow(/schema must be "test"/)
    expect(() =>
      assertTestDatabaseUrl(`postgresql://afterlead_test.ref:p@${pooler}:6543/postgres?pgbouncer=true&connection_limit=2&schema=public`),
    ).toThrow(/schema must be "test"/)
    expect(() =>
      assertTestDatabaseUrl('postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead?schema=test'),
    ).not.toThrow()
    expect(() =>
      assertTestDatabaseUrl(`postgresql://afterlead_test.ref:p@${pooler}:6543/postgres?pgbouncer=true&connection_limit=2&schema=test`),
    ).not.toThrow()
    expect(() =>
      assertTestDatabaseUrl(`postgresql://afterlead_test.ref:p@${pooler}:5432/postgres?schema=test&connection_limit=1`),
    ).not.toThrow()
    expect(() =>
      assertTestDatabaseUrl(`postgresql://afterlead_test.ref:p@${pooler}:5432/postgres?schema=test`),
    ).toThrow(/connection_limit/)
  })

  it('assertTestDatabaseUrl caps remote pools: 2 on the transaction pooler, 1 on the session pooler', () => {
    const pooler = 'aws-0-eu-west-1.pooler.supabase.com'
    expect(() =>
      assertTestDatabaseUrl(`postgresql://afterlead_test.ref:p@${pooler}:6543/postgres?pgbouncer=true&connection_limit=3&schema=test`),
    ).toThrow(/<= 2 on port 6543/)
    expect(() =>
      assertTestDatabaseUrl(`postgresql://afterlead_test.ref:p@${pooler}:5432/postgres?schema=test&connection_limit=2`),
    ).toThrow(/<= 1 on port 5432/)
  })

  it('assertTestDatabaseUrl refuses the shared prod role and a large pool on Supabase', () => {
    const pooler = 'aws-0-eu-west-1.pooler.supabase.com'
    expect(() =>
      assertTestDatabaseUrl(`postgresql://postgres.ref:p@${pooler}:6543/postgres?pgbouncer=true&connection_limit=2&schema=test`),
    ).toThrow(/afterlead_test/)
    expect(() =>
      assertTestDatabaseUrl(`postgresql://afterlead_test.ref:p@${pooler}:6543/postgres?pgbouncer=true&connection_limit=8&schema=test`),
    ).toThrow(/connection_limit/)
    expect(() =>
      assertTestDatabaseUrl(`postgresql://afterlead_test.ref:p@${pooler}:6543/postgres?connection_limit=2&schema=test`),
    ).toThrow(/pgbouncer/)
  })

  it('isRemoteTestDatabase', () => {
    expect(isRemoteTestDatabase('postgresql://a:b@127.0.0.1:5432/afterlead_test?schema=test')).toBe(false)
    expect(
      isRemoteTestDatabase('postgresql://afterlead_test.ref:p@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?schema=test'),
    ).toBe(true)
  })

  it('isLocalDbHost', () => {
    expect(isLocalDbHost('127.0.0.1')).toBe(true)
    expect(isLocalDbHost('localhost')).toBe(true)
    expect(isLocalDbHost('pooler.supabase.com')).toBe(false)
  })

  it('shouldWarnProdRuntimeOnSessionPort only in production on :5432', () => {
    const session =
      'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:5432/postgres'
    const txn =
      'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true'
    expect(shouldWarnProdRuntimeOnSessionPort('production', session)).toBe(true)
    expect(shouldWarnProdRuntimeOnSessionPort('production', txn)).toBe(false)
    expect(shouldWarnProdRuntimeOnSessionPort('development', session)).toBe(false)
  })

  it('extractSupabaseProjectRef from pooler user / db host', () => {
    expect(
      extractSupabaseProjectRef(
        'postgresql://postgres.abc123:secret@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
      ),
    ).toBe('abc123')
    expect(
      extractSupabaseProjectRef('postgresql://postgres:secret@db.xyz789.supabase.co:5432/postgres'),
    ).toBe('xyz789')
    expect(extractSupabaseProjectRef('postgresql://afterlead:x@127.0.0.1:5432/afterlead')).toBeNull()
  })
})
