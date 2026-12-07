/**
 * ONE-TIME backfill: bag formats (WmsPackTemplate « Unité » / « × N ») follow each product's confirmed quantity offers
 * (product offers, workspace default offers, legacy « 2 pièces » variants, confirmed channel multipliers). Missing
 * formats are created, archived ones that are wanted again are reactivated, formats with no offer are archived (never
 * deleted). Mixed bags and commercial-pack bags are never touched. Idempotent; never run by the API itself.
 *
 *   # report only (default): what would change, per workspace — writes NOTHING
 *   npx ts-node --transpile-only --compiler-options '{"module":"CommonJS"}' scripts/backfill-pack-formats.ts [--tenant=vea] [--details]
 *   # apply (needs the explicit flag AND a workspace list); waiting orders are then re-planned
 *   npx ts-node ... scripts/backfill-pack-formats.ts --apply --tenant=vea
 *
 * The run summary is also written to backend/logs/backfill-pack-formats-<timestamp>.json.
 */
process.env.DISABLE_BACKGROUND_JOBS = 'true'
process.env.DEV_API_CONNECTION_LIMIT = process.env.DEV_API_CONNECTION_LIMIT || '3'
process.env.DEV_API_SESSION_CONNECTION_LIMIT = process.env.DEV_API_SESSION_CONNECTION_LIMIT || '1'

import 'dotenv/config'
import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { NestFactory } from '@nestjs/core'

import { AppModule } from '../src/app.module'
import { WmsPrepackService, type FormatSyncPlan } from '../src/inventory/wms-prepack.service'
import { PrismaService } from '../src/prisma/prisma.service'

type Row = {
  tenant: string
  create: number
  reactivate: number
  deactivate: number
  applied?: { created: number; reactivated: number; deactivated: number }
  details?: Record<keyof FormatSyncPlan, string[]>
}

async function main() {
  const apply = process.argv.includes('--apply')
  const details = process.argv.includes('--details')
  const only = process.argv.find((a) => a.startsWith('--tenant='))?.slice('--tenant='.length).split(',').filter(Boolean)
  if (apply && !only?.length) throw new Error('--apply needs --tenant=slug[,slug2]')
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] })
  const prisma = app.get(PrismaService)
  const prepack = app.get(WmsPrepackService)

  const tenants = await prisma.tenant.findMany({
    where: only?.length ? { slug: { in: only } } : {},
    select: { id: true, slug: true },
    orderBy: { slug: 'asc' },
  })
  const report: Row[] = []
  for (const t of tenants) {
    const plan = await prepack.planAllFormats(t.id)
    const n = plan.create.length + plan.reactivate.length + plan.deactivate.length
    if (!n) continue
    const row: Row = {
      tenant: t.slug,
      create: plan.create.length,
      reactivate: plan.reactivate.length,
      deactivate: plan.deactivate.length,
    }
    if (details) {
      row.details = {
        create: plan.create.map((c) => `${c.name} [×${c.size}]`),
        reactivate: plan.reactivate.map((c) => `${c.code} ${c.name} [×${c.size}]`),
        deactivate: plan.deactivate.map((c) => `${c.code} ${c.name} [×${c.size}]`),
      }
    }
    if (apply) row.applied = await prepack.syncAllFormats(t.id, null, { replan: true })
    report.push(row)
    console.log(
      `${apply ? 'APPLIED' : 'WOULD CHANGE'} ${t.slug}: create ${row.create} · reactivate ${row.reactivate} · archive ${row.deactivate}`,
    )
    if (row.details) {
      for (const [kind, list] of Object.entries(row.details)) for (const line of list) console.log(`    ${kind.padEnd(10)} ${line}`)
    }
  }
  if (!report.length) console.log('Nothing to do: every bag format already follows the offers.')
  // Let the fire-and-forget re-plan of waiting orders finish before closing the connection.
  if (apply) await new Promise((r) => setTimeout(r, 5000))
  const summary = { mode: apply ? 'apply' : 'dry-run', at: new Date().toISOString(), workspaces: report.length, report }
  mkdirSync(join(__dirname, '..', 'logs'), { recursive: true })
  const file = join(__dirname, '..', 'logs', `backfill-pack-formats-${Date.now()}.json`)
  writeFileSync(file, JSON.stringify(summary, null, 2))
  console.log(`${summary.mode}: ${report.length} workspace(s) to change. Log: ${file}`)
  await app.close()
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
