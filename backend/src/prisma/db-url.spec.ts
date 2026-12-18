import {
  assertDevApiRejectsLocalDb,
  assertDevDatabaseAllowed,
  assertTestDatabaseName,
  describeDatabaseMode,
  devTransactionOptions,
  extractSupabaseProjectRef,
  isLocalDbHost,
  isPrismaPoolTimeoutError,
  readConnectionLimit,
  shouldWarnProdRuntimeOnSessionPort,
  withPrismaPoolParams,
  isDbUnavailableError,
} from './db-url'

describe('withPrismaPoolParams', () => {
  it('adds socket_timeout so a silently dead socket cannot hold a pool slot forever; keeps an explicit one', () => {
    const base = 'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:6543/postgres'
    const params = { connectionLimit: 10, poolTimeoutSec: 10, socketTimeoutSec: 60 }
    expect(new URL(withPrismaPoolParams(base, params)).searchParams.get('socket_timeout')).toBe('60')
    expect(
      new URL(withPrismaPoolParams(`${base}?socket_timeout=120`, params)).searchParams.get('socket_timeout'),
    ).toBe('120')
    expect(
      new URL(withPrismaPoolParams(base, { connectionLimit: 10, poolTimeoutSec: 10 })).searchParams.get('socket_timeout'),
    ).toBeNull()
  })

  it('adds connect_timeout only when asked; keeps an explicit one', () => {
    const base = 'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:5432/postgres'
    const params = { connectionLimit: 10, poolTimeoutSec: 10 }
    expect(new URL(withPrismaPoolParams(base, { ...params, connectTimeoutSec: 15 })).searchParams.get('connect_timeout')).toBe('15')
    expect(
      new URL(withPrismaPoolParams(`${base}?connect_timeout=30`, { ...params, connectTimeoutSec: 15 })).searchParams.get('connect_timeout'),
    ).toBe('30')
    expect(new URL(withPrismaPoolParams(base, params)).searchParams.get('connect_timeout')).toBeNull()
  })

  it('sets connection_limit, pool_timeout, pgbouncer, application_name', () => {
    const out = withPrismaPoolParams(
      'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:6543/postgres',
      {
        connectionLimit: 10,
        poolTimeoutSec: 10,
        pgbouncer: true,
        applicationName: 'afterlead-api-dev',
      },
    )
    const u = new URL(out)
    expect(u.searchParams.get('connection_limit')).toBe('10')
    expect(u.searchParams.get('pool_timeout')).toBe('10')
    expect(u.searchParams.get('pgbouncer')).toBe('true')
    expect(u.searchParams.get('application_name')).toBe('afterlead-api-dev')
  })

  it('readConnectionLimit + isPrismaPoolTimeoutError', () => {
    expect(
      readConnectionLimit(
        'postgresql://u:p@h:6543/postgres?connection_limit=7&pgbouncer=true',
      ),
    ).toBe(7)
    expect(isPrismaPoolTimeoutError(new Error('Timed out fetching a new connection from the connection pool'))).toBe(
      true,
    )
    expect(isPrismaPoolTimeoutError({ code: 'P2024', message: 'x' })).toBe(true)
    expect(isPrismaPoolTimeoutError(new Error('other'))).toBe(false)
  })
})

describe('devTransactionOptions', () => {
  it('production always keeps the Prisma default', () => {
    expect(devTransactionOptions('production', '30000')).toBeUndefined()
  })

  it('unset or invalid keeps the default', () => {
    expect(devTransactionOptions('development', undefined)).toBeUndefined()
    expect(devTransactionOptions('development', '')).toBeUndefined()
    expect(devTransactionOptions('development', 'abc')).toBeUndefined()
    expect(devTransactionOptions('development', '0')).toBeUndefined()
  })

  it('dev: raises the timeout, maxWait capped at 15 s', () => {
    expect(devTransactionOptions('development', '30000')).toEqual({ timeout: 30_000, maxWait: 15_000 })
    expect(devTransactionOptions(undefined, '8000')).toEqual({ timeout: 8_000, maxWait: 8_000 })
  })
})

describe('db-url guards', () => {
  const keys = ['NODE_ENV', 'ALLOW_REMOTE_DB', 'JEST_WORKER_ID'] as const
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

  it('assertDevApiRejectsLocalDb blocks localhost outside Jest', () => {
    process.env.NODE_ENV = 'development'
    delete process.env.JEST_WORKER_ID
    expect(() =>
      assertDevApiRejectsLocalDb('postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead'),
    ).toThrow(/DB locale/)
    expect(() =>
      assertDevApiRejectsLocalDb(
        'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
      ),
    ).not.toThrow()
    process.env.JEST_WORKER_ID = '1'
    expect(() =>
      assertDevApiRejectsLocalDb('postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test'),
    ).not.toThrow()
    delete process.env.JEST_WORKER_ID
  })

  it('assertTestDatabaseName exige un nom se terminant par _test', () => {
    expect(() =>
      assertTestDatabaseName('postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead'),
    ).toThrow(/_test/)
    expect(() =>
      assertTestDatabaseName('postgresql://afterlead:afterlead@127.0.0.1:5432/afterlead_test'),
    ).not.toThrow()
    expect(() =>
      assertTestDatabaseName(
        'postgresql://u:p@aws-0-eu-west-1.pooler.supabase.com:5432/postgres',
      ),
    ).toThrow(/Supabase production/)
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

describe('isDbUnavailableError', () => {
  const { Prisma } = jest.requireActual('@prisma/client')
  it('connection problems are « unavailable »', () => {
    expect(isDbUnavailableError(new Prisma.PrismaClientInitializationError("Can't reach database server", '6', 'P1001'))).toBe(true)
    for (const code of ['P1001', 'P1002', 'P1008', 'P1017', 'P2024']) {
      expect(isDbUnavailableError(new Prisma.PrismaClientKnownRequestError('x', { code, clientVersion: '6' }))).toBe(true)
    }
    expect(isDbUnavailableError(new Prisma.PrismaClientUnknownRequestError('Error: socket timeout', { clientVersion: '6' }))).toBe(true)
  })
  it('query errors and app errors are not', () => {
    expect(isDbUnavailableError(new Prisma.PrismaClientKnownRequestError('Unique', { code: 'P2002', clientVersion: '6' }))).toBe(false)
    expect(isDbUnavailableError(new Error('ECONNRESET from Shopify'))).toBe(false)
    expect(isDbUnavailableError(null)).toBe(false)
  })
})
