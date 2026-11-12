/**
 * Typed entry for TS scripts — the rules live in assert-test-db.cjs (single source).
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const guard = require('./assert-test-db.cjs') as {
  TEST_SCHEMA: string
  TEST_ROLE: string
  assertTestDatabase: (url: string | undefined, opts?: { label?: string }) => TestDbInfo
  assertTestDatabaseLive: (
    prisma: { $queryRawUnsafe: (sql: string) => Promise<unknown[]> },
    url: string | undefined,
    opts?: { label?: string },
  ) => Promise<TestDbInfo>
  describe: (info: TestDbInfo) => string
}

export type TestDbInfo = {
  host: string
  port: string
  database: string
  schema: string
  role: string
  pgbouncer: boolean
  connectionLimit: number | null
}

export const { TEST_SCHEMA, TEST_ROLE, describe: describeTestDb } = guard

export function assertTestDatabase(
  databaseUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '',
  opts?: { label?: string },
): TestDbInfo {
  return guard.assertTestDatabase(databaseUrl, opts)
}

export const assertTestDatabaseLive = guard.assertTestDatabaseLive
