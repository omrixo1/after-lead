/**
 * TS guard: test fixtures / seeds only on the Postgres schema "test" (never "public").
 * Same rules as assert-test-db.cjs.
 */
export const TEST_SCHEMA = 'test'
export const TEST_ROLE = 'afterlead_test'
const LOCAL = new Set(['localhost', '127.0.0.1', '::1', 'postgres'])

export function parseDb(url: string | undefined): {
  host: string
  database: string
  schema: string
  user: string
} {
  if (!url) return { host: '(unset)', database: '(unset)', schema: '(unset)', user: '' }
  try {
    const u = new URL(url)
    return {
      host: (u.hostname || '').trim().toLowerCase(),
      database: decodeURIComponent((u.pathname || '/').replace(/^\//, '') || ''),
      schema: u.searchParams.get('schema') || 'public',
      user: decodeURIComponent(u.username || ''),
    }
  } catch {
    return { host: '(invalid)', database: '(invalid)', schema: '(invalid)', user: '' }
  }
}

export function isLocalHost(host: string): boolean {
  return LOCAL.has(host) || host.endsWith('.local')
}

export function isTestRole(user: string): boolean {
  return user === TEST_ROLE || user.startsWith(`${TEST_ROLE}.`)
}

export function assertTestDatabase(
  databaseUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '',
  opts?: { label?: string },
): ReturnType<typeof parseDb> {
  const label = opts?.label || 'test write'
  const info = parseDb(databaseUrl)
  if (info.schema !== TEST_SCHEMA) {
    throw new Error(
      `REFUSED (${label}): schema="${info.schema}" (expected ?schema=${TEST_SCHEMA}; "public" is real app data).`,
    )
  }
  if (!isLocalHost(info.host) && !isTestRole(info.user)) {
    throw new Error(`REFUSED (${label}): remote host ${info.host} requires the ${TEST_ROLE} role.`)
  }
  return info
}
