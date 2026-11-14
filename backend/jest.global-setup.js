/**
 * Runs once before all suites: proves on the live connections that tests land in the
 * "test" schema and, on a remote DB, that the role cannot read or write "public".
 */
'use strict'

const { PrismaClient } = require('@prisma/client')

const { assertTestDatabase, isLocalHost, parseDb } = require('./scripts/lib/assert-test-db.cjs')

module.exports = async function globalSetup() {
  for (const key of ['DATABASE_URL', 'DIRECT_URL']) {
    const url = process.env[key]
    assertTestDatabase(url, { label: `jest.global-setup ${key}` })
    const prisma = new PrismaClient({ datasources: { db: { url } } })
    try {
      const [row] = await prisma.$queryRawUnsafe(`
        SELECT current_schema() AS schema,
               COALESCE((SELECT bool_or(has_table_privilege(c.oid, 'SELECT,INSERT,UPDATE,DELETE'))
                         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                         WHERE n.nspname = 'public' AND c.relkind = 'r'), false) AS public_access`)
      if (row.schema !== 'test') {
        throw new Error(`REFUSED (${key}): current_schema()="${row.schema}", expected "test".`)
      }
      if (!isLocalHost(parseDb(url).host) && row.public_access) {
        throw new Error(`REFUSED (${key}): the test role can access tables in "public".`)
      }
    } finally {
      await prisma.$disconnect()
    }
  }
}
