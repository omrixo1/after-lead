#!/usr/bin/env node
/**
 * Wrapper around `prisma migrate deploy` for migrations that cannot run inside
 * Prisma's per-migration transaction (CREATE INDEX CONCURRENTLY).
 *
 * Prod history is untouched: the SQL files keep CONCURRENTLY and their checksums
 * match already-applied rows on sogddoq. Fresh DBs (afterlead_test, CI, future
 * empty project) hit P3018; we recover by applying the file via `pg` with
 * autocommit (no BEGIN), then `prisma migrate resolve --applied`.
 *
 * Also ensures Supabase roles `anon` / `authenticated` exist so
 * `enable_rls_public` REVOKEs succeed on plain Postgres (local/CI).
 *
 * Usage (backend/, DATABASE_URL + DIRECT_URL set — or present in backend/.env):
 *   node scripts/prisma-migrate-deploy.mjs
 *
 * Prod: EXPECTED_SUPABASE_REF must match the URL project ref (never print secrets).
 */
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')

// Prod migrate-db.sh installs pg under MIGRATE_TOOLS. Node ESM ignores NODE_PATH,
// so resolve via createRequire from that tree (falls back to backend/node_modules).
const require = createRequire(
  process.env.MIGRATE_TOOLS
    ? join(process.env.MIGRATE_TOOLS, 'package.json')
    : join(ROOT, 'package.json'),
)
const pg = require('pg')

const CONCURRENT_MIGRATIONS = [
  '20261215150000_stock_variants_indexes',
  '20261219100100_fk_indexes',
  '20261224220000_order_phone_normalized_idx',
]

/**
 * Tiny .env loader (cwd = backend/). Does not override existing process.env.
 * Strips surrounding quotes; ignores comments and blank lines. Never logs values.
 */
function loadEnvFileIfNeeded() {
  const needDirect = !process.env.DIRECT_URL
  const needDb = !process.env.DATABASE_URL
  if (!needDirect && !needDb) return

  const envPath = join(ROOT, '.env')
  if (!existsSync(envPath)) return

  const text = readFileSync(envPath, 'utf8')
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    if (key !== 'DIRECT_URL' && key !== 'DATABASE_URL') continue
    if (process.env[key]) continue
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    process.env[key] = value
  }
}

function dbUrlHost(url) {
  try {
    const u = new URL(url)
    return u.hostname || ''
  } catch {
    const at = url.split('@')[1] || ''
    return at.split('/')[0]?.split(':')[0] || ''
  }
}

function supabaseProjectRef(url) {
  try {
    const u = new URL(url)
    const user = decodeURIComponent(u.username || '')
    if (user.startsWith('postgres.') && user.length > 'postgres.'.length) {
      return user.slice('postgres.'.length)
    }
    const host = u.hostname || ''
    const m = /^db\.([a-z0-9]+)\.supabase\.co$/i.exec(host)
    if (m) return m[1]
  } catch {
    /* fall through */
  }
  return null
}

/** Print host + ref only; abort when EXPECTED_SUPABASE_REF is set and mismatches. */
function assertExpectedSupabaseTarget(url) {
  const expected = process.env.EXPECTED_SUPABASE_REF?.trim()
  if (!expected) return
  const host = dbUrlHost(url)
  const ref = supabaseProjectRef(url)
  console.log(`→ migrate target: host=${host || '?'} ref=${ref || '?'}`)
  if (!ref) {
    console.error('ERREUR : impossible d’extraire le project ref Supabase')
    process.exit(1)
  }
  if (ref !== expected) {
    console.error(
      `ERREUR : ref Supabase « ${ref} » ≠ EXPECTED_SUPABASE_REF « ${expected} » — abort`,
    )
    process.exit(1)
  }
}

function dbUrl() {
  loadEnvFileIfNeeded()
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL
  if (!url) {
    console.error('DIRECT_URL or DATABASE_URL required')
    process.exit(1)
  }
  assertExpectedSupabaseTarget(url)
  return url
}

function runPrisma(args) {
  // Prod migrate-db.sh sets PRISMA_BIN to an isolated install so we never
  // resolve workspace `@afterlead/shared` via `npx` + backend/package.json.
  // Child inherits process.env (including DIRECT_URL / DATABASE_URL loaded above).
  const bin = process.env.PRISMA_BIN
  const r = bin
    ? spawnSync(bin, args, { cwd: ROOT, encoding: 'utf8', env: process.env })
    : spawnSync('npx', ['prisma', ...args], {
        cwd: ROOT,
        encoding: 'utf8',
        env: process.env,
      })
  const out = `${r.stdout || ''}${r.stderr || ''}`
  return { code: r.status ?? 1, out }
}

async function ensureSupabaseStubRoles(client) {
  // On Supabase these roles already exist. On local/CI plain Postgres we need
  // stubs so enable_rls_public REVOKEs succeed. May require CREATEROLE
  // (Postgres.app: create once as the OS superuser via db-test-setup).
  try {
    await client.query(`
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
END$$;
`)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (/permission denied to create role/i.test(msg)) {
      const check = await client.query(
        `SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated')`,
      )
      const have = new Set(check.rows.map((r) => r.rolname))
      if (!have.has('anon') || !have.has('authenticated')) {
        throw new Error(
          'Roles anon/authenticated missing and current DB user cannot CREATE ROLE. ' +
            'Run once as Postgres superuser: ' +
            `CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; ` +
            '(db-test-setup / db-local do this automatically.)',
        )
      }
      return
    }
    throw err
  }
}

const FAILED_JSON_MIGRATION = '20261222130000_disable_legacy_call_outcomes'

async function recoverFailedJsonMigration(client) {
  // Prod P3018: jsonb_array_length ran on the v2 object envelope because
  // Postgres does not short-circuit AND. The failed row blocks later deploys.
  let failed
  try {
    failed = await client.query(
      `SELECT 1
         FROM "_prisma_migrations"
        WHERE migration_name = $1
          AND finished_at IS NULL
          AND rolled_back_at IS NULL
        LIMIT 1`,
      [FAILED_JSON_MIGRATION],
    )
  } catch (err) {
    if (err && err.code === '42P01') return
    throw err
  }
  if (failed.rowCount === 0) return
  console.log(`Recovering failed migration ${FAILED_JSON_MIGRATION}`)
  await applySqlFileOutsideTxn(client, FAILED_JSON_MIGRATION)
}

async function applySqlFileOutsideTxn(client, name) {
  const file = join(ROOT, 'prisma/migrations', name, 'migration.sql')
  if (!existsSync(file)) {
    throw new Error(`Missing migration file: ${file}`)
  }
  const sql = readFileSync(file, 'utf8')
  // Strip line comments; run statement-by-statement (CONCURRENTLY must not share a txn).
  const statements = sql
    .split(/;\s*\n/)
    .map((s) =>
      s
        .split('\n')
        .filter((line) => !/^\s*--/.test(line))
        .join('\n')
        .trim(),
    )
    .filter(Boolean)

  console.log(`→ Applying ${name} via pg (autocommit; CONCURRENTLY OK)…`)
  runPrisma(['migrate', 'resolve', '--rolled-back', name]) // ignore failure if no failed row
  for (const stmt of statements) {
    await client.query(stmt.endsWith(';') ? stmt : `${stmt};`)
  }
  const marked = runPrisma(['migrate', 'resolve', '--applied', name])
  process.stdout.write(marked.out)
  if (marked.code !== 0) {
    throw new Error(`migrate resolve --applied ${name} failed`)
  }
  console.log(`→ Marked ${name} as applied`)
}

function isConcurrentFailure(out) {
  return out.includes('CREATE INDEX CONCURRENTLY cannot run inside a transaction block')
}

function failedConcurrentName(out) {
  for (const m of CONCURRENT_MIGRATIONS) {
    if (out.includes(`Migration name: ${m}`) || out.includes(m)) return m
  }
  return null
}

function schemaFromUrl(url) {
  try {
    const schema = new URL(url).searchParams.get('schema')
    if (schema && /^[A-Za-z_][A-Za-z0-9_]*$/.test(schema)) return schema
  } catch {
    /* default public */
  }
  return 'public'
}

async function main() {
  const url = dbUrl()
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    const schema = schemaFromUrl(url)
    if (schema !== 'public') {
      await client.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`)
      await client.query(`SET search_path TO ${schema}`)
    }
    await ensureSupabaseStubRoles(client)
    await recoverFailedJsonMigration(client)

    const maxRounds = 10
    for (let round = 1; round <= maxRounds; round++) {
      const { code, out } = runPrisma(['migrate', 'deploy'])
      process.stdout.write(out)
      if (code === 0) {
        process.exit(0)
      }
      if (!isConcurrentFailure(out)) {
        process.exit(code)
      }
      const name = failedConcurrentName(out)
      if (!name) {
        console.error('CONCURRENTLY failure but could not identify migration name')
        process.exit(code)
      }
      console.log(
        `Recovering from Prisma transaction block error on ${name} (round ${round}/${maxRounds})`,
      )
      await applySqlFileOutsideTxn(client, name)
    }
    console.error(`Too many CONCURRENTLY recoveries (${maxRounds})`)
    process.exit(1)
  } finally {
    await client.end().catch(() => {})
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
