/**
 * List / repair POSTPONED orders with callbackAt IS NULL.
 *
 * Dry-run by default (lists all tenants). Writes only for test slugs
 * `vea` and `wms-demo-test` when `--apply-tests-only` is passed.
 *
 * Usage:
 *   cd backend && TS_NODE_COMPILER_OPTIONS='{"module":"CommonJS"}' ts-node scripts/repair-postponed-null-callback.ts
 *   … --apply-tests-only
 */
import { config as loadDotenv } from 'dotenv'
import { resolve } from 'path'

loadDotenv({ path: resolve(__dirname, '../.env') })

import { OrderStatus, PrismaClient } from '@prisma/client'

const TEST_SLUGS = new Set(['vea', 'wms-demo-test'])

function argFlag(name: string): boolean {
  return process.argv.includes(name)
}

async function main() {
  const applyTestsOnly = argFlag('--apply-tests-only')
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL / DIRECT_URL required')
  if (process.env.DIRECT_URL) process.env.DATABASE_URL = process.env.DIRECT_URL

  const prisma = new PrismaClient()
  try {
    const rows = await prisma.order.findMany({
      where: { status: OrderStatus.POSTPONED, callbackAt: null },
      select: {
        id: true,
        externalNumber: true,
        updatedAt: true,
        tenant: { select: { slug: true, name: true } },
      },
      orderBy: [{ updatedAt: 'desc' }],
      take: 5_000,
    })

    const bySlug = new Map<string, typeof rows>()
    for (const row of rows) {
      const slug = row.tenant.slug
      const list = bySlug.get(slug) ?? []
      list.push(row)
      bySlug.set(slug, list)
    }

    console.log(
      JSON.stringify(
        {
          dryRun: !applyTestsOnly,
          applyTestsOnly,
          total: rows.length,
          byTenant: [...bySlug.entries()].map(([slug, list]) => ({
            slug,
            count: list.length,
            sample: list.slice(0, 20).map((r) => ({
              id: r.id,
              externalNumber: r.externalNumber,
              updatedAt: r.updatedAt.toISOString(),
            })),
          })),
        },
        null,
        2,
      ),
    )

    if (!applyTestsOnly) {
      console.error(
        '\nDry-run only. Re-run with --apply-tests-only to set callbackAt=now() for vea + wms-demo-test.',
      )
      return
    }

    const testIds = rows.filter((r) => TEST_SLUGS.has(r.tenant.slug)).map((r) => r.id)
    const other = rows.filter((r) => !TEST_SLUGS.has(r.tenant.slug))
    if (other.length) {
      console.error(
        `\nLeaving ${other.length} row(s) on non-test tenants untouched (report above).`,
      )
    }
    if (!testIds.length) {
      console.error('No test-tenant rows to repair.')
      return
    }

    const now = new Date()
    const result = await prisma.order.updateMany({
      where: { id: { in: testIds }, status: OrderStatus.POSTPONED, callbackAt: null },
      data: { callbackAt: now },
    })
    console.log(JSON.stringify({ applied: result.count, callbackAt: now.toISOString() }, null, 2))
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
