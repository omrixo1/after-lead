import 'dotenv/config'

import type { FulfillmentType } from '@prisma/client'
import { PrismaClient } from '@prisma/client'

import {
  effectiveFulfillmentTypeFromOrder,
  normalizeFulfillmentModesFromConfig,
} from '../src/shopify/resolve-execution-fulfillment-type'

const prisma = new PrismaClient()

const TARGET_STATUSES = ['CONFIRMED', 'SHIPPED', 'RETURNED'] as const

type BackfillOptions = {
  dryRun: boolean
  limit: number | null
}

function parseArgs(): BackfillOptions {
  const args = new Set(process.argv.slice(2))
  const limitArg = process.argv.find((a) => a.startsWith('--limit='))
  const parsedLimit = limitArg ? Number.parseInt(limitArg.split('=')[1] ?? '', 10) : NaN
  return {
    dryRun: !args.has('--write'),
    limit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : null,
  }
}

function resolveExecutionType(row: {
  executionFulfillmentType: FulfillmentType | null
  fulfillmentActiveModesSnapshot: string[]
  fulfillmentConfig: { type: FulfillmentType | null } | null
  packPickOrder: { fulfillmentType: FulfillmentType } | null
}): FulfillmentType | null {
  if (row.packPickOrder?.fulfillmentType) {
    return row.packPickOrder.fulfillmentType
  }
  const fromOrder = effectiveFulfillmentTypeFromOrder({
    executionFulfillmentType: row.executionFulfillmentType,
    fulfillmentActiveModesSnapshot: row.fulfillmentActiveModesSnapshot,
    fulfillmentConfig: row.fulfillmentConfig,
  })
  if (fromOrder) return fromOrder
  const snap = row.fulfillmentActiveModesSnapshot?.filter(Boolean) ?? []
  if (snap.length > 0) {
    const modes = normalizeFulfillmentModesFromConfig({
      fulfillmentActiveModes: snap,
      configType: null,
    })
    return modes[0] ?? null
  }
  return row.fulfillmentConfig?.type ?? null
}

async function main() {
  const options = parseArgs()
  console.log(
    `Backfill executionFulfillmentType (dryRun=${options.dryRun}${options.limit ? `, limit=${options.limit}` : ''})`,
  )

  const rows = await prisma.universalOrder.findMany({
    where: {
      status: { in: [...TARGET_STATUSES] },
      executionFulfillmentType: null,
    },
    select: {
      id: true,
      status: true,
      executionFulfillmentType: true,
      fulfillmentActiveModesSnapshot: true,
      fulfillmentConfig: { select: { type: true } },
      packPickOrder: { select: { fulfillmentType: true } },
    },
    take: options.limit ?? undefined,
    orderBy: { firstSeenAt: 'asc' },
  })

  const byType: Record<string, number> = {}
  let updated = 0
  let skipped = 0

  for (const row of rows) {
    const next = resolveExecutionType(row)
    if (!next) {
      skipped += 1
      console.warn(`[skip] order=${row.id} status=${row.status} — type introuvable`)
      continue
    }
    byType[next] = (byType[next] ?? 0) + 1
    if (!options.dryRun) {
      await prisma.universalOrder.update({
        where: { id: row.id },
        data: { executionFulfillmentType: next },
      })
    }
    updated += 1
  }

  console.log(`Candidates: ${rows.length}`)
  console.log(`Would update / updated: ${updated}`)
  console.log(`Skipped (no type): ${skipped}`)
  console.log('By type:', byType)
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
