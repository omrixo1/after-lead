/**
 * Before any suite: the live connection must be on schema `test` (and, on Supabase,
 * the afterlead_test role with no access to `public`).
 */
'use strict'

const { PrismaClient } = require('@prisma/client')
const { assertTestDatabaseLive, describe } = require('./scripts/lib/assert-test-db.cjs')

module.exports = async function globalSetup() {
  const checks = [
    ['DATABASE_URL', process.env.DATABASE_URL],
    ['DIRECT_URL', process.env.DIRECT_URL],
  ]
  for (const [label, url] of checks) {
    const prisma = new PrismaClient({ datasources: { db: { url } } })
    try {
      const live = await assertTestDatabaseLive(prisma, url, { label: `jest ${label}` })
      // eslint-disable-next-line no-console
      console.log(`\n[test-db] ${label} live: ${describe(live)}`)
    } finally {
      await prisma.$disconnect()
    }
  }
}
