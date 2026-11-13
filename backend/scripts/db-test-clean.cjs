/**
 * Empties every table of the Postgres schema `test` (keeps `_prisma_migrations`), so each
 * verify starts from the same state. Refuses unless the URL and the live connection target
 * schema `test` (on Supabase: role afterlead_test, no access to `public`).
 * Run through: node -r ./scripts/load-env-test.cjs scripts/db-test-clean.cjs
 */
'use strict'

const { PrismaClient } = require('@prisma/client')
const { TEST_SCHEMA, assertTestDatabaseLive, describe } = require('./lib/assert-test-db.cjs')

async function main() {
  const url = process.env.DIRECT_URL
  const prisma = new PrismaClient({ datasources: { db: { url } } })
  try {
    const live = await assertTestDatabaseLive(prisma, url, { label: 'db-test-clean' })
    const tables = await prisma.$queryRawUnsafe(
      `SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables
        WHERE schemaname = '${TEST_SCHEMA}' AND tablename <> '_prisma_migrations'`,
    )
    if (tables.length) {
      await prisma.$executeRawUnsafe(
        `TRUNCATE TABLE ${tables.map((t) => t.name).join(', ')} RESTART IDENTITY CASCADE`,
      )
    }
    console.log(`Emptied ${tables.length} tables in schema "${TEST_SCHEMA}" on ${describe(live)}`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
