/**
 * ONE-TIME backfill: gives the workspace's resolved carrier to orders waiting for a label (« À étiqueter » /
 * « Attente colis ») that were confirmed before carriers existed. Idempotent (assigned orders are never touched) and
 * never run by the API itself.
 *
 *   # report only (default): what would change, per workspace — writes NOTHING
 *   npx ts-node --transpile-only --compiler-options '{"module":"CommonJS"}' scripts/backfill-order-carriers.ts
 *   # apply (needs the explicit flag; restrict with --tenant=slug,slug2)
 *   npx ts-node ... scripts/backfill-order-carriers.ts --apply [--tenant=vea]
 *
 * The run summary is also written to backend/logs/backfill-order-carriers-<timestamp>.json.
 */
process.env.DISABLE_BACKGROUND_JOBS = 'true'
process.env.DEV_API_CONNECTION_LIMIT = process.env.DEV_API_CONNECTION_LIMIT || '3'
process.env.DEV_API_SESSION_CONNECTION_LIMIT = process.env.DEV_API_SESSION_CONNECTION_LIMIT || '1'

import 'dotenv/config'
import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { PrismaService } from '../src/prisma/prisma.service'
import { OrderCarrierBackfillService } from '../src/shipping/order-carrier-backfill.service'

async function main() {
  const apply = process.argv.includes('--apply')
  const only = process.argv.find((a) => a.startsWith('--tenant='))?.slice('--tenant='.length).split(',').filter(Boolean)
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const prisma = app.get(PrismaService)
  const backfill = app.get(OrderCarrierBackfillService)

  const tenantIds = await backfill.tenantsToFix()
  const tenants = await prisma.tenant.findMany({
    where: { id: { in: tenantIds }, ...(only?.length ? { slug: { in: only } } : {}) },
    select: { id: true, slug: true },
    orderBy: { slug: 'asc' },
  })
  console.log(`Workspaces with orders missing a livreur: ${tenants.length}`)
  const report: Array<{ tenant: string; eligible: number; byCarrier: Record<string, number>; unresolved: number; assigned?: number }> = []
  for (const t of tenants) {
    const plan = await backfill.plan(t.id)
    if (!plan.eligible) continue
    const row: (typeof report)[number] = { tenant: t.slug, ...plan }
    if (apply) row.assigned = await backfill.backfillTenant(t.id)
    report.push(row)
    console.log(`${apply ? 'APPLIED' : 'WOULD CHANGE'} ${t.slug}: ${plan.eligible} order(s) without carrier`, plan.byCarrier, plan.unresolved ? `no livreur configured yet (would get « Mes propres livreurs »)=${plan.unresolved}` : '')
  }
  if (!report.length) console.log('Nothing to do: no order waiting for a label is missing its carrier.')
  const summary = { mode: apply ? 'apply' : 'dry-run', at: new Date().toISOString(), workspaces: report.length, orders: report.reduce((n, r) => n + r.eligible, 0), report }
  mkdirSync(join(__dirname, '..', 'logs'), { recursive: true })
  const file = join(__dirname, '..', 'logs', `backfill-order-carriers-${Date.now()}.json`)
  writeFileSync(file, JSON.stringify(summary, null, 2))
  console.log(`${summary.mode}: ${summary.orders} order(s) in ${summary.workspaces} workspace(s). Log: ${file}`)
  await app.close()
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
