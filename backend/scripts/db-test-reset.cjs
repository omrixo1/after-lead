/**
 * Drops and recreates the Postgres schema `test` (Jest data only).
 * Refuses unless both the URL and the live connection target schema `test`
 * (on Supabase: role afterlead_test, no access to `public`).
 * Run through: node -r ./scripts/load-env-test.cjs scripts/db-test-reset.cjs
 */
'use strict'

const { PrismaClient } = require('@prisma/client')
const { TEST_SCHEMA, assertTestDatabaseLive, describe } = require('./lib/assert-test-db.cjs')

async function main() {
  const url = process.env.DIRECT_URL
  const prisma = new PrismaClient({ datasources: { db: { url } } })
  try {
    const live = await assertTestDatabaseLive(prisma, url, { label: 'db-test-reset' })
    console.log(`Resetting schema "${TEST_SCHEMA}" on ${describe(live)}`)
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${TEST_SCHEMA}" CASCADE`)
    await prisma.$executeRawUnsafe(`CREATE SCHEMA "${TEST_SCHEMA}" AUTHORIZATION CURRENT_USER`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
