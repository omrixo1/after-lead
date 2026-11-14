/**
 * Test database setup: migrate (and optionally reset) the Postgres schema "test" only.
 *   npm run db:test-setup              # migrate deploy + seed status fixtures
 *   npm run db:test-setup -- --reset   # drop every object in schema "test" first
 *   npm run db:test-setup -- --demo    # also seed the wms-demo tenant (review servers on --test-schema)
 * Run through load-env-test.cjs (backend/.env.test + .env.test.local). Refuses "public".
 */
'use strict'

const { spawnSync } = require('child_process')
const path = require('path')
const { PrismaClient } = require('@prisma/client')

const { assertTestDatabase, parseDb, TEST_SCHEMA } = require('./lib/assert-test-db.cjs')

const backendDir = path.join(__dirname, '..')

function guard() {
  for (const key of ['DATABASE_URL', 'DIRECT_URL']) {
    const info = assertTestDatabase(process.env[key], { label: `db:test-setup ${key}` })
    if (info.schema === 'public' || info.schema !== TEST_SCHEMA) {
      throw new Error(`REFUSED: ${key} targets schema "${info.schema}". Only "${TEST_SCHEMA}" may be reset or migrated.`)
    }
  }
}

async function assertConnectedToTestSchema(prisma) {
  const [row] = await prisma.$queryRawUnsafe('SELECT current_schema() AS schema')
  if (row.schema !== TEST_SCHEMA) {
    throw new Error(`REFUSED: connection resolves to schema "${row.schema}", not "${TEST_SCHEMA}".`)
  }
}

async function resetTestSchema() {
  const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } })
  try {
    await assertConnectedToTestSchema(prisma)
    await prisma.$executeRawUnsafe(`
      DO $$
      DECLARE r record;
      BEGIN
        FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = '${TEST_SCHEMA}' LOOP
          EXECUTE format('DROP TABLE IF EXISTS %I.%I CASCADE', '${TEST_SCHEMA}', r.tablename);
        END LOOP;
        FOR r IN SELECT p.oid::regprocedure AS fn FROM pg_proc p
                 JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '${TEST_SCHEMA}' LOOP
          EXECUTE format('DROP FUNCTION IF EXISTS %s CASCADE', r.fn);
        END LOOP;
        FOR r IN SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                 WHERE n.nspname = '${TEST_SCHEMA}' AND t.typtype IN ('e', 'd', 'c') AND t.typrelid = 0 LOOP
          EXECUTE format('DROP TYPE IF EXISTS %I.%I CASCADE', '${TEST_SCHEMA}', r.typname);
        END LOOP;
        FOR r IN SELECT sequencename FROM pg_sequences WHERE schemaname = '${TEST_SCHEMA}' LOOP
          EXECUTE format('DROP SEQUENCE IF EXISTS %I.%I CASCADE', '${TEST_SCHEMA}', r.sequencename);
        END LOOP;
      END $$;`)
    console.log(`[db:test-setup] schema "${TEST_SCHEMA}" emptied`)
  } finally {
    await prisma.$disconnect()
  }
}

function run(label, args) {
  console.log(`[db:test-setup] ${label}`)
  const res = spawnSync(process.execPath, args, { cwd: backendDir, env: process.env, stdio: 'inherit' })
  if (res.status !== 0) process.exit(res.status ?? 1)
}

async function main() {
  guard()
  const db = parseDb(process.env.DIRECT_URL)
  console.log(`[db:test-setup] host=${db.host} schema=${db.schema} user=${db.user.split('.')[0]}`)
  if (process.argv.includes('--reset')) await resetTestSchema()
  run('prisma migrate deploy', [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'])
  run('seed status fixtures', [
    require.resolve('ts-node/dist/bin.js'),
    '--compiler-options',
    '{"module":"CommonJS"}',
    'scripts/seed-status-fixtures.ts',
  ])
  if (process.argv.includes('--demo')) {
    run('seed wms-demo tenant', [
      require.resolve('ts-node/dist/bin.js'),
      '--compiler-options',
      '{"module":"CommonJS"}',
      'scripts/seed-wms-demo.ts',
    ])
  }
  console.log('[db:test-setup] OK')
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
