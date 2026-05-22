import 'dotenv/config'

import type { FulfillmentType } from '@prisma/client'
import { PrismaClient } from '@prisma/client'

import { normalizeFulfillmentModesFromConfig } from '../src/shopify/resolve-execution-fulfillment-type'

const prisma = new PrismaClient()

const TARGET_STATUSES = ['OPEN', 'PENDING'] as const

type BackfillOptions = {
  dryRun: boolean
  tenantId: string | null
  limit: number | null
}

function parseArgs(): BackfillOptions {
  const args = process.argv.slice(2)
  const argSet = new Set(args)
  const tenantArg = args.find((a) => a.startsWith('--tenant-id='))
  const limitArg = args.find((a) => a.startsWith('--limit='))
  const parsedLimit = limitArg ? Number.parseInt(limitArg.split('=')[1] ?? '', 10) : NaN
  return {
    dryRun: !argSet.has('--write'),
    tenantId: tenantArg?.split('=')[1]?.trim() || null,
    limit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : null,
  }
}

function parseAppSettingsModes(raw: unknown): FulfillmentType[] {
  if (!Array.isArray(raw)) return []
  return normalizeFulfillmentModesFromConfig({
    fulfillmentActiveModes: raw.map((m) => String(m)),
    configType: null,
  })
}

/** Modes actifs courants du tenant : AppSettings JSON, puis meilleure FulfillmentConfig. */
async function resolveTenantCurrentActiveModes(tenantId: string): Promise<FulfillmentType[]> {
  const app = await prisma.appSettings.findUnique({
    where: { tenantId },
    select: { fulfillmentActiveModes: true },
  })
  const fromApp = parseAppSettingsModes(app?.fulfillmentActiveModes)
  if (fromApp.length >= 2) return fromApp

  const configs = await prisma.fulfillmentConfig.findMany({
    where: { tenantId },
    select: { fulfillmentActiveModes: true, type: true, isDefault: true },
    orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
  })

  let best = fromApp
  for (const row of configs) {
    const modes = normalizeFulfillmentModesFromConfig({
      fulfillmentActiveModes: row.fulfillmentActiveModes,
      configType: row.type,
    })
    if (modes.length > best.length) best = modes
  }
  return best
}

async function main() {
  const options = parseArgs()
  console.log(
    `Backfill fulfillmentActiveModesSnapshot (dryRun=${options.dryRun}${options.tenantId ? `, tenantId=${options.tenantId}` : ''}${options.limit ? `, limit=${options.limit}` : ''})`,
  )

  const tenants = options.tenantId
    ? [{ id: options.tenantId }]
    : await prisma.tenant.findMany({ select: { id: true } })

  let totalCandidates = 0
  let totalUpdated = 0
  const snapshotCounts: Record<string, number> = {}

  for (const tenant of tenants) {
    const currentModes = await resolveTenantCurrentActiveModes(tenant.id)
    if (currentModes.length < 2) {
      console.log(
        `[skip-tenant] ${tenant.id} — ${currentModes.length} mode(s) actif(s) (<2, pas de backfill multi-mode)`,
      )
      continue
    }

    const snapshotKey = JSON.stringify(currentModes)
    snapshotCounts[snapshotKey] = snapshotCounts[snapshotKey] ?? 0

    const rows = await prisma.universalOrder.findMany({
      where: {
        tenantId: tenant.id,
        status: { in: [...TARGET_STATUSES] },
        fulfillmentActiveModesSnapshot: { isEmpty: true },
      },
      select: {
        id: true,
        sourceOrderId: true,
        status: true,
        fulfillmentActiveModesSnapshot: true,
      },
      take: options.limit ?? undefined,
      orderBy: { firstSeenAt: 'asc' },
    })

    if (rows.length === 0) continue

    console.log(
      `[tenant] ${tenant.id} currentModes=${currentModes.join(',')} candidates=${rows.length}`,
    )

    for (const row of rows) {
      totalCandidates += 1
      console.log(
        `  ${options.dryRun ? '[dry-run]' : '[write]'} order=${row.sourceOrderId} status=${row.status} snapshot=${JSON.stringify(currentModes)}`,
      )
      if (!options.dryRun) {
        await prisma.universalOrder.update({
          where: { id: row.id },
          data: { fulfillmentActiveModesSnapshot: currentModes },
        })
      }
      totalUpdated += 1
      snapshotCounts[snapshotKey] = (snapshotCounts[snapshotKey] ?? 0) + 1
    }
  }

  console.log('---')
  console.log(`Candidates: ${totalCandidates}`)
  console.log(`${options.dryRun ? 'Would update' : 'Updated'}: ${totalUpdated}`)
  console.log('New snapshot values:', snapshotCounts)
  console.log(
    options.dryRun
      ? 'Dry run complete. Re-run with --write to persist.'
      : 'Write run complete.',
  )
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
